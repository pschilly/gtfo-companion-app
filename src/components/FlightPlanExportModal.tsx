import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneLanding,
  AirplaneTakeoff,
  ArrowsClockwise,
  BookOpen,
  Camera,
  Check,
  CheckCircle,
  Copy,
  Eye,
  FilePdf,
  FolderOpen,
  FolderSimple,
  Images,
  LinkSimple,
  Moon,
  RoadHorizon,
  Sun,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { fetchFlightPlanAirfieldCharts } from '../services/airbaseProcedureService';
import { fetchCampaignMapPayload } from '../services/campaignMapService';
import {
  buildPublicKneeboardUrl,
  fetchMyKneeboardConfig,
  MemberOpenKneeboardConfig,
  regenerateMyKneeboardToken,
  setActiveKneeboardFlightPlan,
} from '../services/openKneeboardService';
import {
  buildKneeboardPageList,
  KneeboardScaledThumbnail,
} from './kneeboard/KneeboardPageRenderer';
import {
  buildKneeboardPdfFromPngPages,
  exportClientKneeboardPages,
  fetchFlightPlanKneeboardData,
  renderKneeboardPagesToPngs,
} from '../services/kneeboardRenderService';
import {
  openPdfBytesExternalViewer,
  resolveAircraftKneeboardDirCommand,
} from '../services/flightPlanService';
import {
  ExportKneeboardResult,
  formatPagesToRangeSpec,
  getFlightPlanPrefix,
  getStoredPdfExportTheme,
  parsePageRangeSpec,
  PdfExportTheme,
  setStoredPdfExportTheme,
  uint8ArrayToBase64,
} from '../services/pdfKneeboardService';
import {
  getParentDirectoryPath,
  isOpenableDownloadFile,
} from '../services/notificationService';
import {
  clearKneeboardExportsCommand,
  getKneeboardExportStatsCommand,
  isTauriRuntime,
  openLocalPath,
  pickFolderCommand,
  saveBinaryFileCommand,
  trackKneeboardExportFileCommand,
} from '../services/tauriBridge';
import {
  captureKneeboardRoutePages,
  RouteScreenshotChunk,
  saveRouteChunkPng,
} from '../views/campaigns/map/mapScreenshot';
import {
  AirbaseChartType,
  FlightPlanAirfieldChartsResponse,
  FlightPlanDetail,
  KneeboardExportStats,
} from '../types';
import { KneeboardDataPayload } from '../types/kneeboard';

export interface FlightPlanExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: FlightPlanDetail | null;
  initialTheme?: PdfExportTheme;
  onThemeChange?: (theme: PdfExportTheme) => void;
  onExportComplete?: (result: ExportKneeboardResult) => void;
  onCaptureRouteScreenshots?: (
    plan: FlightPlanDetail,
    theme: 'light' | 'dark',
    onProgress?: (current: number, total: number, label: string) => void
  ) => Promise<RouteScreenshotChunk[]>;
}

export const FlightPlanExportModal: React.FC<FlightPlanExportModalProps> = ({
  isOpen,
  onClose,
  plan,
  initialTheme,
  onThemeChange,
  onExportComplete,
  onCaptureRouteScreenshots,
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

  // Client-side kneeboard JSON data & page selection state
  const [kneeboardData, setKneeboardData] = useState<KneeboardDataPayload | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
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

  // Airfield charts selection state
  const [chartsInfo, setChartsInfo] = useState<FlightPlanAirfieldChartsResponse | null>(null);
  const [isLoadingCharts, setIsLoadingCharts] = useState(false);
  const [selectedChartIds, setSelectedChartIds] = useState<Set<number>>(() => new Set());

  // EFB standard pages selection state (all selected by default)
  const [selectedStandardPageIds, setSelectedStandardPageIds] = useState<Set<number>>(
    () => new Set()
  );

  // Chunked route map screenshots state
  const [routeChunks, setRouteChunks] = useState<RouteScreenshotChunk[]>([]);
  const [selectedChunkIds, setSelectedChunkIds] = useState<Set<string>>(() => new Set());
  const [isCapturingRouteChunks, setIsCapturingRouteChunks] = useState(false);
  const [routeChunkProgress, setRouteChunkProgress] = useState<string | null>(null);
  const [includeChunksOnExport, setIncludeChunksOnExport] = useState(true);
  const [isSavingChunks, setIsSavingChunks] = useState(false);
  const [savedChunkFiles, setSavedChunkFiles] = useState<string[]>([]);
  const autoCaptureKeyRef = useRef<string>('');

  // OpenKneeboard live personal link state
  const [okbConfig, setOkbConfig] = useState<MemberOpenKneeboardConfig | null>(null);
  const [isLoadingOkb, setIsLoadingOkb] = useState(false);
  const [isUpdatingOkb, setIsUpdatingOkb] = useState(false);
  const [okbCopied, setOkbCopied] = useState(false);
  const [okbNotice, setOkbNotice] = useState<string | null>(null);

  // Cache fetched kneeboard JSON payload per plan while modal is open
  const kneeboardCacheRef = useRef<{
    planKey: string;
    data: KneeboardDataPayload | null;
  }>({ planKey: '', data: null });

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
    setRouteChunks([]);
    setSelectedChunkIds(new Set());
    setRouteChunkProgress(null);
    setSavedChunkFiles([]);
    autoCaptureKeyRef.current = '';
    setOkbNotice(null);
    setOkbCopied(false);
    setIsLoadingCharts(true);
    setKneeboardData(null);
    setPreviewError(null);
    setChartsInfo(plan?.airfield_charts ?? null);
    setSelectedChartIds(
      new Set((plan?.airfield_charts?.charts || []).map((c) => c.id))
    );
    setSelectedStandardPageIds(new Set());
  }, [initialTheme, isOpen, planKey, plan]);

  const loadKneeboardData = useCallback(
    async (forceReload = false) => {
      if (!plan) return;
      if (!forceReload && kneeboardCacheRef.current.planKey === planKey && kneeboardCacheRef.current.data) {
        setKneeboardData(kneeboardCacheRef.current.data);
        setSelectedStandardPageIds(
          new Set((kneeboardCacheRef.current.data.standard_pages || []).map((p) => p.id))
        );
        return;
      }

      setIsLoadingPreview(true);
      setIsLoadingCharts(true);
      setPreviewError(null);

      try {
        const data = await fetchFlightPlanKneeboardData(
          baseUrl,
          plan.id || plan.identifier,
          token
        );
        kneeboardCacheRef.current = { planKey, data };
        setKneeboardData(data);

        const charts = (data.airfield_charts || []) as FlightPlanAirfieldChartsResponse['charts'];
        const depAb = charts.find((c) => c.role === 'departure' || c.role === 'both');
        const arrAb = charts.find((c) => c.role === 'arrival' || c.role === 'both');
        setChartsInfo((prev) => ({
          departure_airbase: prev?.departure_airbase ?? (depAb ? { id: depAb.airbase_id, name: depAb.airbase_name || '', icao: depAb.airbase_icao || null } : null),
          destination_airbase: prev?.destination_airbase ?? (arrAb ? { id: arrAb.airbase_id, name: arrAb.airbase_name || '', icao: arrAb.airbase_icao || null } : null),
          charts,
        }));
        setSelectedChartIds(new Set(charts.map((c) => c.id)));
        setSelectedStandardPageIds(new Set((data.standard_pages || []).map((p) => p.id)));
      } catch (err) {
        setPreviewError(
          err instanceof Error
            ? err.message
            : 'Unable to fetch kneeboard data. Synthetic fallback kneeboard remains available.'
        );
        setKneeboardData(null);
      } finally {
        setIsLoadingPreview(false);
        setIsLoadingCharts(false);
      }
    },
    [baseUrl, plan, planKey, token]
  );

  useEffect(() => {
    if (!isOpen || !plan) return;
    void loadKneeboardData(false);

    let cancelled = false;
    fetchFlightPlanAirfieldCharts(baseUrl, plan.id || plan.identifier, token)
      .then((res) => {
        if (cancelled) return;
        setChartsInfo(res);
        setSelectedChartIds((prev) => (prev.size > 0 ? prev : new Set(res.charts.map((c) => c.id))));
      })
      .catch(() => {
        // kneeboard-data already carries active charts
      });

    return () => {
      cancelled = true;
    };
  }, [baseUrl, isOpen, loadKneeboardData, plan, planKey, token]);

  const availableCharts = useMemo(() => chartsInfo?.charts ?? [], [chartsInfo]);
  const selectedChartIdsList = useMemo(
    () =>
      availableCharts
        .filter((c) => selectedChartIds.has(c.id))
        .map((c) => c.id)
        .sort((a, b) => a - b),
    [availableCharts, selectedChartIds]
  );

  const availableStandardPages = useMemo(
    () => kneeboardData?.standard_pages ?? [],
    [kneeboardData]
  );
  const selectedStandardPageIdsList = useMemo(
    () =>
      availableStandardPages
        .filter((p) => selectedStandardPageIds.has(p.id))
        .map((p) => p.id),
    [availableStandardPages, selectedStandardPageIds]
  );
  const standardPageFilter =
    availableStandardPages.length > 0 ? selectedStandardPageIdsList : null;

  const previewPages = useMemo(() => {
    if (!kneeboardData) return [];
    return buildKneeboardPageList(kneeboardData, {
      includeCharts: availableCharts.length === 0 ? true : selectedChartIdsList.length > 0,
      selectedChartIds: availableCharts.length > 0 ? selectedChartIdsList : null,
      selectedStandardPageIds: standardPageFilter,
    });
  }, [availableCharts.length, kneeboardData, selectedChartIdsList, standardPageFilter]);

  const numPages = previewPages.length;

  useEffect(() => {
    if (numPages > 0 && !pageRangeInput.trim()) {
      setPageRangeInput(`1-${numPages}`);
    }
  }, [numPages, pageRangeInput]);

  const handleToggleChartId = (chartId: number) => {
    setSelectedChartIds((prev) => {
      const next = new Set(prev);
      if (next.has(chartId)) {
        next.delete(chartId);
      } else {
        next.add(chartId);
      }
      return next;
    });
    setPageMode('all');
    setPageRangeInput('');
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
  };

  const handleToggleChartType = (chartType: AirbaseChartType) => {
    const matchingIds = availableCharts
      .filter((c) => c.type === chartType)
      .map((c) => c.id);
    if (matchingIds.length === 0) return;
    setSelectedChartIds((prev) => {
      const next = new Set(prev);
      const allSelected = matchingIds.every((id) => next.has(id));
      matchingIds.forEach((id) => {
        if (allSelected) next.delete(id);
        else next.add(id);
      });
      return next;
    });
    setPageMode('all');
    setPageRangeInput('');
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
  };

  const handleSelectAllCharts = (selectAll: boolean) => {
    setSelectedChartIds(
      selectAll ? new Set(availableCharts.map((c) => c.id)) : new Set()
    );
    setPageMode('all');
    setPageRangeInput('');
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
  };

  const resetAfterStandardSelectionChange = () => {
    setPageMode('all');
    setPageRangeInput('');
    setExportResult(null);
    setSavedPdfPath(null);
    setSavedPdfPageCount(null);
  };

  const handleToggleStandardPageId = (pageId: number) => {
    setSelectedStandardPageIds((prev) => {
      const next = new Set(prev);
      if (next.has(pageId)) {
        next.delete(pageId);
      } else {
        next.add(pageId);
      }
      return next;
    });
    resetAfterStandardSelectionChange();
  };

  const handleSelectAllStandardPages = (selectAll: boolean) => {
    setSelectedStandardPageIds(
      selectAll ? new Set(availableStandardPages.map((p) => p.id)) : new Set()
    );
    resetAfterStandardSelectionChange();
  };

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

  const selectedRouteChunks = useMemo(
    () => routeChunks.filter((c) => selectedChunkIds.has(c.id)),
    [routeChunks, selectedChunkIds]
  );

  const buildSelectedPageDescriptors = useCallback(() => {
    if (!kneeboardData) {
      return { allPages: [], selectedIndices: [] as number[], selectedPages: undefined as number[] | undefined, isSubset: false };
    }

    const baseSelected =
      numPages > 0 && pageMode === 'range'
        ? parsedRange.pages
        : Array.from({ length: numPages }, (_, i) => i + 1);
    const baseSelectedSet = new Set(baseSelected);
    const selectedIds = new Set(
      previewPages
        .filter((_, idx) => baseSelectedSet.has(idx + 1))
        .map((p) => p.id)
    );

    const activeChunks = includeChunksOnExport ? selectedRouteChunks : [];
    const allPages = buildKneeboardPageList(kneeboardData, {
      includeCharts: availableCharts.length === 0 ? true : selectedChartIdsList.length > 0,
      selectedChartIds: availableCharts.length > 0 ? selectedChartIdsList : null,
      selectedStandardPageIds: standardPageFilter,
      routeMapChunks: activeChunks,
    });

    const selectedIndices: number[] = [];
    allPages.forEach((p, idx) => {
      if (p.kind === 'route_map' || selectedIds.has(p.id)) {
        selectedIndices.push(idx);
      }
    });

    const isSubset = Boolean(
      numPages > 0 && pageMode === 'range' && baseSelected.length < numPages
    );

    return {
      allPages,
      selectedIndices,
      selectedPages: isSubset ? baseSelected : undefined,
      isSubset,
    };
  }, [
    availableCharts.length,
    includeChunksOnExport,
    kneeboardData,
    numPages,
    pageMode,
    parsedRange.pages,
    previewPages,
    selectedChartIdsList,
    selectedRouteChunks,
    standardPageFilter,
  ]);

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

    let data = kneeboardData;
    if (!data) {
      data = await fetchFlightPlanKneeboardData(baseUrl, plan.id || plan.identifier, token);
      kneeboardCacheRef.current = { planKey, data };
      setKneeboardData(data);
    }

    const built = buildSelectedPageDescriptors();
    const pagesToUse = built.allPages.length > 0
      ? built.allPages
      : buildKneeboardPageList(data, {
          includeCharts: availableCharts.length === 0 ? true : selectedChartIdsList.length > 0,
          selectedChartIds: availableCharts.length > 0 ? selectedChartIdsList : null,
          selectedStandardPageIds: standardPageFilter,
          routeMapChunks: includeChunksOnExport ? selectedRouteChunks : [],
        });
    const indicesToUse = built.selectedIndices.length > 0
      ? built.selectedIndices
      : pagesToUse.map((_, idx) => idx);

    const pngs = await renderKneeboardPagesToPngs({
      data,
      allPages: pagesToUse,
      selectedPageIndices: indicesToUse,
      theme,
      scale: 2,
      baseUrl,
      token,
    });

    const bytes = await buildKneeboardPdfFromPngPages(pngs.map((p) => p.bytes));
    return {
      bytes,
      selectedPages: built.selectedPages,
      isSubset: built.isSubset,
      pageCount: pngs.length,
    };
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
        addNotification({
          title: 'Flight Plan PDF Saved',
          message: `${fileName}${payload.pageCount ? ` (${payload.pageCount} pages)` : ''}`,
          category: 'download',
          actionTab: 'atc',
          actionFlightPlanId: plan.id || plan.identifier,
          fingerprint: `download:pdf:${Date.now()}:${saved}`,
          metadata: {
            filePath: saved,
            folderPath: getParentDirectoryPath(saved),
            fileName,
            canOpenFile: isOpenableDownloadFile(saved),
          },
        });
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

  const exportableRoutePoints = useMemo(() => {
    const pts = (plan?.route_points || []).filter(
      (p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng))
    );
    return pts.map((p) => ({
      lat: Number(p.lat),
      lng: Number(p.lng),
      name: p.name ?? null,
    }));
  }, [plan?.route_points]);

  const planCampaignId =
    (plan as any)?.campaign_id ?? (plan as any)?.campaign?.id ?? null;
  const canCaptureRouteChunks = Boolean(
    onCaptureRouteScreenshots || (planCampaignId != null && String(planCampaignId).trim() !== '')
  );

  const handleCaptureRouteChunks = useCallback(async () => {
    if (!plan || !canCaptureRouteChunks || isCapturingRouteChunks) return;
    if (exportableRoutePoints.length < 2) {
      setExportError('Add at least 2 route waypoints to capture route map screenshots.');
      return;
    }

    setExportError(null);
    setSavedChunkFiles([]);
    setIsCapturingRouteChunks(true);
    setRouteChunkProgress('Rendering offscreen kneeboard map...');

    try {
      let captured: RouteScreenshotChunk[];
      if (onCaptureRouteScreenshots) {
        captured = await onCaptureRouteScreenshots(
          plan,
          theme,
          (current, total, label) => {
            setRouteChunkProgress(`Rendering ${current}/${total}: ${label}`);
          }
        );
      } else {
        setRouteChunkProgress('Loading campaign map data...');
        const fetchedMap = await fetchCampaignMapPayload(baseUrl, planCampaignId, {
          discordId: userSession?.id || undefined,
          token: token || undefined,
        });
        captured = await captureKneeboardRoutePages({
          plan,
          mapData: fetchedMap,
          selectedMissionId: (plan as any)?.mission_id ?? null,
          selectedSortieId: (plan as any)?.sortie_id ?? null,
          theme,
          pointsPerChunk: 3,
          logoBase64: kneeboardData?.logo_base64 ?? null,
          squadronLogoBase64: kneeboardData?.squadron_logo_base64 ?? null,
          onProgress: (current, total, label) => {
            setRouteChunkProgress(`Rendering ${current}/${total}: ${label}`);
          },
        });
      }
      setRouteChunks(captured);
      setSelectedChunkIds(new Set(captured.map((c) => c.id)));
      addLog(
        'success',
        'ATC',
        `Captured ${captured.length} route map kneeboard page(s) for ${plan.identifier || 'flight plan'}`
      );
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to capture route map screenshots.'
      );
    } finally {
      setIsCapturingRouteChunks(false);
      setRouteChunkProgress(null);
    }
  }, [
    plan,
    canCaptureRouteChunks,
    onCaptureRouteScreenshots,
    isCapturingRouteChunks,
    exportableRoutePoints.length,
    theme,
    baseUrl,
    planCampaignId,
    userSession?.id,
    token,
    kneeboardData,
    addLog,
  ]);

  // Automatically capture route preview pages by default once kneeboardData (with logos) is ready
  useEffect(() => {
    if (!isOpen || !plan || !canCaptureRouteChunks || isLoadingPreview) return;
    if (exportableRoutePoints.length < 2) return;
    const key = `${planKey}:${theme}`;
    if (autoCaptureKeyRef.current === key) return;
    autoCaptureKeyRef.current = key;
    void handleCaptureRouteChunks();
  }, [
    isOpen,
    plan,
    planKey,
    theme,
    canCaptureRouteChunks,
    isLoadingPreview,
    exportableRoutePoints.length,
    handleCaptureRouteChunks,
  ]);

  const handleSaveRouteChunks = async () => {
    if (!plan || selectedRouteChunks.length === 0 || isSavingChunks) return;
    setIsSavingChunks(true);
    setExportError(null);
    try {
      const prefix = getFlightPlanPrefix(plan);
      const destDir = (targetDir || defaultAircraftDir).trim();
      const written: string[] = [];
      for (const chunk of selectedRouteChunks) {
        const fname = `${prefix}-${chunk.fileNameSuffix}.png`;
        await saveRouteChunkPng(chunk.bytes, destDir, fname);
        written.push(fname);
      }
      setSavedChunkFiles(written);
      void refreshFolderExportStats();
      addLog(
        'success',
        'ATC',
        `Saved ${written.length} route map screenshot(s) to ${destDir || 'Downloads'}`
      );
      if (isTauriRuntime() && destDir) {
        const singleFilePath = written.length === 1 ? `${destDir.replace(/[\\/]+$/, '')}\\${written[0]}` : undefined;
        addNotification({
          title: written.length === 1 ? 'Route Map Screenshot Saved' : 'Route Map Screenshots Saved',
          message: written.length === 1 ? written[0] : `Saved ${written.length} PNG screenshot(s) to ${destDir}`,
          category: 'download',
          actionTab: 'atc',
          actionFlightPlanId: plan.id || plan.identifier,
          fingerprint: `download:route:${Date.now()}:${destDir}`,
          metadata: {
            filePath: singleFilePath,
            folderPath: destDir,
            fileName: written.length === 1 ? written[0] : undefined,
            canOpenFile: Boolean(singleFilePath && isOpenableDownloadFile(singleFilePath)),
          },
        });
      }
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Failed to save route map screenshots.'
      );
    } finally {
      setIsSavingChunks(false);
    }
  };

  const hasPortalAuth = Boolean(token || userSession?.hasPortalToken);

  useEffect(() => {
    if (!isOpen || !plan || !hasPortalAuth) return;
    let cancelled = false;
    setIsLoadingOkb(true);
    fetchMyKneeboardConfig(baseUrl, token)
      .then((cfg) => {
        if (!cancelled) setOkbConfig(cfg);
      })
      .catch(() => {
        // ignore if endpoint not deployed yet
      })
      .finally(() => {
        if (!cancelled) setIsLoadingOkb(false);
      });
    return () => {
      cancelled = true;
    };
  }, [baseUrl, hasPortalAuth, isOpen, plan, token]);

  const okbUrl = okbConfig?.token ? buildPublicKneeboardUrl(okbConfig.token, baseUrl) : '';
  const isPlanPinnedToOkb = Boolean(
    plan && okbConfig?.active_flight_plan_id && Number(okbConfig.active_flight_plan_id) === Number(plan.id)
  );

  const handlePushToOpenKneeboard = async () => {
    if (!plan || !hasPortalAuth || isUpdatingOkb) return;
    setIsUpdatingOkb(true);
    setOkbNotice(null);
    setExportError(null);
    try {
      const updated = await setActiveKneeboardFlightPlan(
        baseUrl,
        {
          flight_plan_id: plan.id || plan.identifier,
          theme,
          include_charts: availableCharts.length > 0 ? selectedChartIdsList.length > 0 : true,
        },
        token
      );
      setOkbConfig(updated);
      setOkbNotice('Pinned to your OpenKneeboard live link. It will auto-refresh in VR within 30s.');
      addLog('success', 'ATC', `Pinned ${plan.identifier || plan.callsign || 'flight plan'} to OpenKneeboard live link.`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to update OpenKneeboard active plan.');
    } finally {
      setIsUpdatingOkb(false);
    }
  };

  const handleCopyOkbUrl = async () => {
    if (!okbUrl) return;
    try {
      await navigator.clipboard.writeText(okbUrl);
      setOkbCopied(true);
      setTimeout(() => setOkbCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRegenerateOkbLink = async () => {
    if (!hasPortalAuth || isUpdatingOkb) return;
    setIsUpdatingOkb(true);
    setOkbNotice(null);
    setExportError(null);
    try {
      const updated = await regenerateMyKneeboardToken(baseUrl, token);
      setOkbConfig(updated);
      setOkbNotice('Generated a new private link. Previous OpenKneeboard links are now revoked.');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to regenerate OpenKneeboard link.');
    } finally {
      setIsUpdatingOkb(false);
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
      const built = buildSelectedPageDescriptors();

      const result = await exportClientKneeboardPages({
        plan,
        data: kneeboardData,
        allPages: built.allPages.length > 0 ? built.allPages : undefined,
        selectedPageIndices: built.selectedIndices.length > 0 ? built.selectedIndices : undefined,
        routeMapChunks: includeChunksOnExport ? selectedRouteChunks : [],
        baseUrl,
        customDcsPath,
        customTargetDir: targetDir.trim() || undefined,
        theme,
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

      const singleExportPath =
        result.fileNames.length === 1
          ? `${result.targetDirectory.replace(/[\\/]+$/, '')}\\${result.fileNames[0]}`
          : undefined;
      addNotification({
        title: 'Kneeboard Export Complete',
        message: `Saved ${result.pageCount} ${theme}-mode page(s) (${result.prefix}) to ${result.targetDirectory}`,
        category: 'download',
        actionTab: 'atc',
        actionFlightPlanId: plan.id || plan.identifier,
        fingerprint: `download:kneeboard:${Date.now()}:${result.targetDirectory}`,
        metadata: {
          filePath: singleExportPath,
          folderPath: result.targetDirectory,
          fileName: singleExportPath ? result.fileNames[0] : undefined,
          canOpenFile: Boolean(singleExportPath && isOpenableDownloadFile(singleExportPath)),
        },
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
      onClick={(e) => e.stopPropagation()}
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

          {/* 3. Linked Airfield Charts */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 inline-flex items-center gap-1.5">
                  <Images className="w-3.5 h-3.5 text-emerald-400" weight="duotone" />
                  <span>3. Airfield Charts</span>
                </span>
                {chartsInfo?.departure_airbase && (
                  <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[10px] font-mono text-sky-300">
                    DEP: {chartsInfo.departure_airbase.icao || chartsInfo.departure_airbase.name}
                  </span>
                )}
                {chartsInfo?.destination_airbase && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono text-emerald-300">
                    ARR: {chartsInfo.destination_airbase.icao || chartsInfo.destination_airbase.name}
                  </span>
                )}
              </div>

              {availableCharts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  {(['ground', 'departure', 'arrival'] as const).map((t) => {
                    const matching = availableCharts.filter((c) => c.type === t);
                    if (matching.length === 0) return null;
                    const allOn = matching.every((c) => selectedChartIds.has(c.id));
                    const label = t === 'ground' ? 'Ground' : t === 'departure' ? 'Departure' : 'Arrival';
                    const colorClass =
                      t === 'ground'
                        ? allOn
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-stone-900 border-stone-800 text-stone-400'
                        : t === 'departure'
                          ? allOn
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-stone-900 border-stone-800 text-stone-400'
                          : allOn
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                            : 'bg-stone-900 border-stone-800 text-stone-400';
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => handleToggleChartType(t)}
                        className={`px-2 py-0.5 rounded-lg border font-semibold cursor-pointer transition ${colorClass}`}
                      >
                        {label} ({matching.length})
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleSelectAllCharts(true)}
                    className="px-2 py-0.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectAllCharts(false)}
                    className="px-2 py-0.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
                  >
                    None
                  </button>
                </div>
              )}
            </div>

            {isLoadingCharts ? (
              <p className="text-[11px] text-stone-500">Checking linked airfield charts...</p>
            ) : !chartsInfo?.departure_airbase && !chartsInfo?.destination_airbase ? (
              <p className="text-[11px] text-stone-500">
                Link a departure or arrival airfield on this flight plan to include airfield charts.
              </p>
            ) : availableCharts.length === 0 ? (
              <p className="text-[11px] text-stone-500">
                No charts uploaded yet for{' '}
                {[chartsInfo.departure_airbase?.name, chartsInfo.destination_airbase?.name]
                  .filter((v, i, arr) => v && arr.indexOf(v) === i)
                  .join(' / ')}
                .
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                {availableCharts.map((chart) => {
                  const checked = selectedChartIds.has(chart.id);
                  const roleTag =
                    chart.role === 'both' ? 'DEP & ARR' : chart.role === 'arrival' ? 'ARR' : 'DEP';
                  const badgeCls =
                    chart.type === 'ground'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                      : chart.type === 'departure'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/35'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35';
                  return (
                    <button
                      key={chart.id}
                      type="button"
                      onClick={() => handleToggleChartId(chart.id)}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                        checked
                          ? 'bg-stone-900 border-emerald-500/60 ring-1 ring-emerald-500/30'
                          : 'bg-stone-950/60 border-stone-800 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <div className="w-10 h-12 rounded border border-stone-700 bg-white overflow-hidden shrink-0">
                        {chart.url ? (
                          <img
                            src={chart.url}
                            alt={chart.title}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-stone-900 text-stone-500">
                            <Images className="w-3.5 h-3.5" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`px-1 py-0.2 rounded border text-[9px] font-bold uppercase inline-flex items-center gap-0.5 ${badgeCls}`}
                          >
                            {chart.type === 'ground' ? (
                              <RoadHorizon className="w-2.5 h-2.5" />
                            ) : chart.type === 'departure' ? (
                              <AirplaneTakeoff className="w-2.5 h-2.5" />
                            ) : (
                              <AirplaneLanding className="w-2.5 h-2.5" />
                            )}
                            {chart.type_short}
                          </span>
                          <span className="text-[9px] font-mono text-stone-400">
                            {chart.airbase_icao || ''} {roleTag}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-stone-100 truncate">
                          {chart.title}
                        </div>
                        {chart.runway && (
                          <div className="text-[9px] font-mono text-stone-500">
                            {(chart.runways?.length ?? 0) > 1 ? 'RWYS' : 'RWY'} {chart.runway}
                          </div>
                        )}
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                            : 'border-stone-700'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" weight="bold" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3b. EFB Standard Pages */}
          {availableStandardPages.length > 0 && (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-purple-400" weight="duotone" />
                  <span>
                    EFB Standard Pages ({selectedStandardPageIdsList.length}/
                    {availableStandardPages.length})
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => handleSelectAllStandardPages(true)}
                    className="px-2 py-0.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectAllStandardPages(false)}
                    className="px-2 py-0.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
                  >
                    None
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
                {availableStandardPages.map((stdPage) => {
                  const checked = selectedStandardPageIds.has(stdPage.id);
                  const scopeCls =
                    stdPage.scope_type === 'taskforce'
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/35'
                      : stdPage.scope_type === 'squadron'
                        ? 'bg-purple-500/20 text-purple-300 border-purple-500/35'
                        : 'bg-teal-500/20 text-teal-300 border-teal-500/35';
                  return (
                    <button
                      key={stdPage.id}
                      type="button"
                      onClick={() => handleToggleStandardPageId(stdPage.id)}
                      className={`p-2 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                        checked
                          ? 'bg-stone-900 border-purple-500/60 ring-1 ring-purple-500/30'
                          : 'bg-stone-950/60 border-stone-800 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <div className="w-8 h-8 rounded-lg border border-stone-700 bg-stone-900 flex items-center justify-center shrink-0 text-stone-400">
                        {stdPage.page_type === 'image' ? (
                          <Images className="w-4 h-4" />
                        ) : (
                          <BookOpen className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <span
                          className={`inline-block px-1 rounded border text-[9px] font-bold uppercase ${scopeCls}`}
                        >
                          {stdPage.scope_short_label}
                        </span>
                        <div className="text-[11px] font-semibold text-stone-100 truncate">
                          {stdPage.title}
                        </div>
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-purple-500 border-purple-400 text-stone-950'
                            : 'border-stone-700'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" weight="bold" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 4. Page Selection */}
          <div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 block">
                  4. Pages to Include
                </span>
                <p className="text-xs text-stone-400 mt-0.5">
                  Export all pages or enter a print-style range (e.g.{' '}
                  <code className="text-stone-300">1-3, 5, 7-8</code>) or click thumbnails below.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadKneeboardData(true)}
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
            ) : kneeboardData && previewPages.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 max-h-[290px] overflow-y-auto pr-1">
                {previewPages.map((page, idx) => {
                  const pageNum = idx + 1;
                  const isSelected = selectedPageSet.has(pageNum);
                  return (
                    <button
                      key={`${theme}-${page.id}`}
                      type="button"
                      onClick={() => handleTogglePageThumbnail(pageNum)}
                      className={`group relative rounded-xl border overflow-hidden text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-400 ring-2 ring-amber-400/40 bg-stone-900'
                          : 'border-stone-800 bg-stone-950 opacity-55 hover:opacity-90'
                      }`}
                    >
                      <div className="aspect-[210/297] bg-stone-950 overflow-hidden">
                        <KneeboardScaledThumbnail
                          page={page}
                          data={kneeboardData}
                          pages={previewPages}
                          pageIndex={idx}
                          theme={theme}
                        />
                      </div>
                      <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 text-[11px] font-mono bg-stone-950/90 border-t border-stone-800">
                        <span className="text-stone-200 font-semibold truncate">
                          P{pageNum} - {page.title || `Page ${pageNum}`}
                        </span>
                        {isSelected ? (
                          <span className="w-4 h-4 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center shrink-0">
                            <Check className="w-2.5 h-2.5" weight="bold" />
                          </span>
                        ) : (
                          <span className="w-4 h-4 rounded-full border border-stone-700 shrink-0" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          {/* Chunked Route Map Screenshots (works from both Campaign Map and Flight Plans page) */}
          {canCaptureRouteChunks && (
            <div className="p-3.5 rounded-xl bg-stone-950/60 border border-stone-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
                    <Camera className="w-4 h-4 text-amber-400" weight="duotone" />
                    <span>Route Map Screenshots (Chunked)</span>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Renders A4 portrait kneeboard pages offscreen (no map panning) with a route
                    overview, broader leg segments, tactical markings, threats, and a leg summary.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {routeChunks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleSaveRouteChunks()}
                      disabled={isSavingChunks || selectedRouteChunks.length === 0 || isCapturingRouteChunks}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingChunks
                        ? 'Saving...'
                        : `Save ${selectedRouteChunks.length} PNG${selectedRouteChunks.length === 1 ? '' : 's'}`}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCaptureRouteChunks()}
                    disabled={isCapturingRouteChunks || exportableRoutePoints.length < 2}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isCapturingRouteChunks ? (
                      <>
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        <span>{routeChunkProgress || 'Capturing...'}</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3.5 h-3.5" />
                        <span>{routeChunks.length > 0 ? 'Re-capture Chunks' : 'Capture Route Chunks'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {exportableRoutePoints.length < 2 && (
                <p className="text-[11px] text-amber-300/80">
                  Add at least 2 route waypoints to enable route screenshot capture.
                </p>
              )}

              {routeChunks.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-400">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-stone-300">
                      <input
                        type="checkbox"
                        checked={includeChunksOnExport}
                        onChange={(e) => setIncludeChunksOnExport(e.target.checked)}
                        className="rounded border-stone-700 bg-stone-900 accent-amber-500"
                      />
                      <span>Include selected map chunks when exporting kneeboard PNGs</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteChunks([]);
                        setSelectedChunkIds(new Set());
                        setSavedChunkFiles([]);
                      }}
                      className="text-stone-400 hover:text-stone-200 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                    {routeChunks.map((chunk) => {
                      const isSelected = selectedChunkIds.has(chunk.id);
                      return (
                        <button
                          key={chunk.id}
                          type="button"
                          onClick={() =>
                            setSelectedChunkIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(chunk.id)) next.delete(chunk.id);
                              else next.add(chunk.id);
                              return next;
                            })
                          }
                          className={`group rounded-lg border overflow-hidden text-left transition cursor-pointer ${
                            isSelected
                              ? 'border-amber-500/80 bg-amber-500/10'
                              : 'border-stone-800 bg-stone-900/60 opacity-65 hover:opacity-90'
                          }`}
                        >
                          <div className="relative aspect-[210/297] bg-stone-950 overflow-hidden">
                            <img
                              src={chunk.dataUrl}
                              alt={chunk.label}
                              className="w-full h-full object-cover"
                            />
                            <span
                              className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-full flex items-center justify-center ${
                                isSelected
                                  ? 'bg-amber-500 text-stone-950'
                                  : 'bg-stone-900/80 border border-stone-600'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5" weight="bold" />}
                            </span>
                          </div>
                          <div className="px-2 py-1 text-[11px] font-medium text-stone-200 truncate">
                            {chunk.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {savedChunkFiles.length > 0 && (
                <div className="text-[11px] text-emerald-300 flex flex-wrap items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" weight="bold" />
                  <span>Saved {savedChunkFiles.length} map PNG(s):</span>
                  <span className="font-mono text-stone-300">{savedChunkFiles.join(', ')}</span>
                </div>
              )}
            </div>
          )}

          {/* OpenKneeboard Live Web Dashboard Link */}
          {hasPortalAuth && (
            <div className="p-3.5 rounded-xl bg-stone-950/60 border border-stone-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
                    <LinkSimple className="w-4 h-4 text-amber-400" weight="duotone" />
                    <span>OpenKneeboard Live Web Dashboard</span>
                    {isPlanPinnedToOkb && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-300 uppercase">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Paste your private link once into OpenKneeboard (Tabs → Web Dashboard). Use{' '}
                    <strong className="text-stone-300">Send to OpenKneeboard</strong> anytime to switch plans.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handlePushToOpenKneeboard()}
                  disabled={isUpdatingOkb || isLoadingOkb}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingOkb ? (
                    <>
                      <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                      <span>Updating...</span>
                    </>
                  ) : (
                    <>
                      <LinkSimple className="w-3.5 h-3.5" />
                      <span>{isPlanPinnedToOkb ? 'Refresh on OpenKneeboard' : 'Send to OpenKneeboard'}</span>
                    </>
                  )}
                </button>
              </div>

              {okbUrl && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={okbUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-[220px] px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-[11px] font-mono text-stone-300 focus:outline-none focus:border-amber-500/60"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyOkbUrl()}
                    className="px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {okbCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" weight="bold" />
                        <span className="text-emerald-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-amber-400" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRegenerateOkbLink()}
                    disabled={isUpdatingOkb}
                    title="Generate a new private token and immediately revoke the previous link"
                    className="px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-rose-950/60 border border-stone-700 hover:border-rose-500/40 text-xs font-semibold text-stone-400 hover:text-rose-200 cursor-pointer disabled:opacity-50"
                  >
                    Regenerate
                  </button>
                </div>
              )}

              {okbNotice && (
                <div className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" weight="bold" />
                  <span>{okbNotice}</span>
                </div>
              )}
            </div>
          )}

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
