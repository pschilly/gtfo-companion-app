import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfjsWorker from '../workers/pdfjsWorkerPolyfill?worker&url';
import { invoke } from '@tauri-apps/api/core';
import { isTrustedPortalAuthUrl } from '../utils/sanitizeHtml';
import { FlightPlanDetail, FlightPlanSummary } from '../types';
import {
  appendPdfChartParams,
  appendPdfThemeParam,
  getFlightPlanPdfUrl,
  installAircraftKneeboardPageCommand,
  resolveAircraftKneeboardDirCommand,
} from './flightPlanService';
import {
  clearKneeboardExportsCommand,
  isTauriRuntime,
  isUnauthorizedError,
  notifyPortalUnauthorized,
  resolveBrowserAuthToken,
} from './tauriBridge';

// Configure pdf.js worker URL
try {
  if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
  }
} catch (e) {
  console.warn('Failed to set pdfjs workerSrc:', e);
}

export type PdfExportTheme = 'light' | 'dark';

export const PDF_EXPORT_THEME_STORAGE_KEY = 'gtfo_pdf_export_theme';

export function getStoredPdfExportTheme(): PdfExportTheme {
  try {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(PDF_EXPORT_THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') {
        return saved;
      }
    }
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

export function setStoredPdfExportTheme(theme: PdfExportTheme): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(PDF_EXPORT_THEME_STORAGE_KEY, theme);
    }
  } catch {
    // ignore storage access issues
  }
}

/**
 * Derives clean Flight Plan prefix following GTFO kneeboard convention:
 * e.g., "FP-TARCAP", "FP-VIPER 1-1", etc.
 */
export function getFlightPlanPrefix(plan: FlightPlanDetail | FlightPlanSummary): string {
  const identifier = (plan.identifier || '').trim();
  if (identifier) {
    const prefixed = identifier.toUpperCase().startsWith('FP-')
      ? identifier
      : `FP-${identifier}`;
    return prefixed.replace(/[/\\?%*:|"<>]/g, '_');
  }

  const fallback = (plan.callsign || plan.name || 'TARCAP').trim();
  const prefixed = fallback.toUpperCase().startsWith('FP-')
    ? fallback
    : `FP-${fallback}`;
  return prefixed.replace(/[/\\?%*:|"<>]/g, '_');
}

/**
 * Converts a base64 string to a Uint8Array
 */
function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts a Uint8Array into a standard base64 string.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

/**
 * Parses a print-style page selection specification (e.g., "1-3, 5, 7-9") into sorted unique 1-based page numbers.
 */
export function parsePageRangeSpec(
  spec: string,
  totalPages: number
): { pages: number[]; error: string | null } {
  const maxPages = Math.max(0, Math.floor(totalPages));
  if (maxPages <= 0) {
    return { pages: [], error: 'Document has no pages.' };
  }

  const trimmed = (spec || '').trim();
  if (!trimmed) {
    return { pages: [], error: 'Enter at least one page or range (e.g., 1-3, 5).' };
  }

  const tokens = trimmed.split(',').map((t) => t.trim());
  if (tokens.some((t) => t === '')) {
    return { pages: [], error: 'Remove trailing or empty commas in page range.' };
  }

  const selected = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const pageNum = Number(token);
      if (pageNum < 1 || pageNum > maxPages) {
        return {
          pages: [],
          error: `Page ${pageNum} is out of range (1–${maxPages}).`,
        };
      }
      selected.add(pageNum);
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      if (start < 1 || end < 1 || start > maxPages || end > maxPages) {
        return {
          pages: [],
          error: `Range "${token}" is out of bounds (1–${maxPages}).`,
        };
      }
      if (start > end) {
        return {
          pages: [],
          error: `Invalid range "${token}": start page must be ≤ end page.`,
        };
      }
      for (let p = start; p <= end; p++) {
        selected.add(p);
      }
      continue;
    }

    return {
      pages: [],
      error: `Invalid page entry "${token}". Use numbers or ranges like "1-3, 5".`,
    };
  }

  const pages = Array.from(selected).sort((a, b) => a - b);
  return { pages, error: null };
}

/**
 * Formats an array of 1-based page numbers into a compact range string (e.g., [1, 2, 3, 5] -> "1-3, 5").
 */
export function formatPagesToRangeSpec(pages: number[]): string {
  const sorted = Array.from(new Set(pages.filter((n) => Number.isInteger(n) && n > 0))).sort(
    (a, b) => a - b
  );
  if (sorted.length === 0) return '';

  const parts: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === end + 1) {
      end = curr;
    } else {
      parts.push(start === end ? `${start}` : `${start}-${end}`);
      start = curr;
      end = curr;
    }
  }
  parts.push(start === end ? `${start}` : `${start}-${end}`);

  return parts.join(', ');
}

/**
 * Fetches PDF bytes as a Uint8Array.
 * Uses native Tauri command if available (bypassing CORS), otherwise browser fetch.
 */
export async function fetchPdfBytes(pdfUrl: string, token?: string): Promise<Uint8Array> {
  if (isTauriRuntime()) {
    try {
      const base64Data = await invoke<string>('fetch_portal_binary', {
        endpointUrl: pdfUrl,
        accessToken: token || null,
      });
      if (base64Data && base64Data.length > 0) {
        return base64ToUint8Array(base64Data);
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
        throw err;
      }
      console.warn('Native fetch_portal_binary failed, falling back to browser fetch:', err);
    }
  }

  const headers: Record<string, string> = {
    Accept: 'application/pdf, application/octet-stream, */*',
  };
  const effectiveToken = resolveBrowserAuthToken(token);
  if (effectiveToken && isTrustedPortalAuthUrl(pdfUrl)) {
    headers['Authorization'] = `Bearer ${effectiveToken}`;
  }

  const response = await fetch(pdfUrl, { headers });
  if (!response.ok) {
    if (response.status === 401) {
      notifyPortalUnauthorized('PDF download returned HTTP 401.');
    }
    throw new Error(`Failed to download PDF: HTTP ${response.status} ${response.statusText}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

export interface PdfPreviewPageThumbnail {
  pageNum: number;
  dataUrl: string;
  title?: string;
  isChart?: boolean;
}

function inferPdfPageTitle(textItems: string[], pageNum: number): string {
  const joined = textItems.join(' ').replace(/\s+/g, ' ').trim();
  const upper = joined.toUpperCase();

  // First detect explicit ICAO-prefixed airfield chart headers (e.g. "OMAM - Parking", "OMAA - ILS RWY 31R")
  const icaoChartMatch = joined.match(
    /\b([A-Z]{4})\s*[-–:]\s*(Parking|Ground|Aerodrome|Airport|Approach|Departure|Arrival|Taxi|ILS|TACAN|VOR|RNAV|SID|STAR|VFR|Pattern|Chart|[A-Za-z0-9 /&()-]{3,32})/i
  );
  if (
    icaoChartMatch &&
    !/\b(FLIGHT PLAN OVERVIEW|MISSION BRIEF|WAYPOINT|NAV LOG|LOADOUT)\b/.test(upper)
  ) {
    return `${icaoChartMatch[1].toUpperCase()} - ${icaoChartMatch[2].trim().slice(0, 28)}`;
  }

  // Word-boundary flight plan kneeboard headings (prevents substrings like "EW" matching "NEW"/"VIEW")
  if (/\b(OVERVIEW|MISSION BRIEF|FLIGHT SUMMARY|SORTIE SUMMARY)\b/.test(upper)) return 'Overview';
  if (/\b(WAYPOINTS?|ROUTE PLAN|NAV LOG|NAVIGATION LOG|STEERPOINTS?)\b/.test(upper)) return 'Route';
  if (/\b(COMMS|RADIOS?|FREQUENC(?:Y|IES)|PRESETS?|UHF|VHF)\b/.test(upper)) return 'Comms';
  if (/\b(LOADOUT|ORDNANCE|STORES|MUNITIONS|WEAPONS)\b/.test(upper)) return 'Loadout';
  if (/\b(TARGETS?|DMPI|STRIKE|OBJECTIVES?)\b/.test(upper)) return 'Targets';
  if (/\b(MIDS|DATALINK|LINK[\s-]?16|STN)\b/.test(upper)) return 'MIDS / Datalink';
  if (/\b(COUNTERMEASURES?|CMDS|CHAFF|FLARES?)\b/.test(upper)) return 'CMDS';
  if (/\b(SUPPORT ASSETS?|TANKERS?|AWACS|RECON|CSAR)\b/.test(upper)) return 'Support';
  if (/\b(THREATS?|SAMS?|ORDER OF BATTLE|ORBAT)\b/.test(upper)) return 'Threats';
  if (/\b(FUEL|WEIGHT|ENDURANCE|BINGO)\b/.test(upper)) return 'Fuel / Weight';
  if (/\b(WEATHER|METAR|ATMOS|ALTIMETER|WINDS?)\b/.test(upper)) return 'Weather';
  if (/\b(REMARKS|BRIEFING NOTES)\b/.test(upper)) return 'Remarks';

  if (
    /\b(AIRFIELD CHART|APPROACH|DEPARTURE|ARRIVAL|SID|STAR|ILS|TACAN RWY|VOR RWY|RNAV|AERODROME|GROUND CHART|PARKING)\b/.test(
      upper
    )
  ) {
    const chartMatch = joined.match(
      /([A-Z0-9]{3,4}\s*[-–]\s*[A-Za-z0-9 /&()-]{3,32}|(?:SID|STAR|ILS|TACAN|VOR|RNAV|APPROACH|DEPARTURE|ARRIVAL|GROUND|PARKING)[^|•\n]{0,28})/i
    );
    return chartMatch ? chartMatch[0].trim().slice(0, 32) : 'Airfield Chart';
  }

  // Fallback: first short clean line from the top of the page
  for (const raw of textItems) {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && clean.length <= 28 && !/^[\d\s:./-]+$/.test(clean)) {
      return clean;
    }
  }
  return `Page ${pageNum}`;
}

/**
 * Loads a PDF and renders lightweight thumbnail previews for every page so the user can inspect and pick pages.
 */
export async function loadPdfPreviewPages(
  pdfBytes: Uint8Array,
  theme: PdfExportTheme = 'light',
  previewScale = 0.45
): Promise<{ numPages: number; thumbnails: PdfPreviewPageThumbnail[] }> {
  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    useSystemFonts: true,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;
    const thumbnails: PdfPreviewPageThumbnail[] = [];

    for (let pageNum = 1; pageNum <= numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: previewScale });

      let title = `Page ${pageNum}`;
      let isChart = false;
      try {
        const textContent = await page.getTextContent();
        const items = (textContent.items as Array<{ str?: string }>)
          .map((it) => (typeof it.str === 'string' ? it.str : ''))
          .filter(Boolean)
          .slice(0, 60);
        title = inferPdfPageTitle(items, pageNum);
        isChart =
          title.startsWith('Chart:') ||
          title === 'Airfield Chart' ||
          /^[A-Z]{4}\s*-\s*/.test(title);
      } catch {
        // leave default title if text extraction fails
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(`Could not create 2D canvas context for preview page ${pageNum}`);
      }

      ctx.fillStyle = theme === 'dark' ? '#0c0a09' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      thumbnails.push({
        pageNum,
        dataUrl: canvas.toDataURL('image/png'),
        title,
        isChart,
      });

      canvas.width = 0;
      canvas.height = 0;
    }

    return { numPages, thumbnails };
  } finally {
    if (pdfDoc) {
      await pdfDoc.cleanup().catch(() => {});
    }
    await loadingTask.destroy().catch(() => {});
  }
}

export interface RenderPdfPagesOptions {
  scale?: number;
  selectedPages?: number[];
  theme?: PdfExportTheme;
  onProgress?: (current: number, total: number, pageNum: number) => void;
}

export interface RenderedPdfPagePng {
  pageNum: number;
  base64: string;
}

/**
 * Renders selected (or all) pages of a PDF document to PNG base64 strings.
 * Scale of 2.0 provides crisp 150-200 DPI resolution for DCS in-cockpit kneeboards.
 */
export async function renderPdfPagesToPngBase64(
  pdfBytes: Uint8Array,
  options: RenderPdfPagesOptions = {}
): Promise<RenderedPdfPagePng[]> {
  const { scale = 2.0, selectedPages, theme = 'light', onProgress } = options;

  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    useSystemFonts: true,
  });

  let pdfDoc: Awaited<typeof loadingTask.promise> | null = null;
  try {
    pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages;

    const targetPages =
      selectedPages && selectedPages.length > 0
        ? Array.from(new Set(selectedPages.filter((p) => p >= 1 && p <= numPages))).sort(
            (a, b) => a - b
          )
        : Array.from({ length: numPages }, (_, idx) => idx + 1);

    if (targetPages.length === 0) {
      throw new Error('No valid pages selected to render.');
    }

    const images: RenderedPdfPagePng[] = [];

    for (let i = 0; i < targetPages.length; i++) {
      const pageNum = targetPages[i];
      onProgress?.(i + 1, targetPages.length, pageNum);
      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(`Could not create 2D canvas context for page ${pageNum}`);
      }

      // Fill opaque theme backdrop to prevent transparent DCS kneeboard rendering artifacts
      ctx.fillStyle = theme === 'dark' ? '#0c0a09' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvas,
        canvasContext: ctx,
        viewport,
      }).promise;

      const dataUrl = canvas.toDataURL('image/png');
      const base64Only = dataUrl.replace(/^data:image\/png;base64,/, '');
      images.push({ pageNum, base64: base64Only });

      canvas.width = 0;
      canvas.height = 0;
    }

    return images;
  } finally {
    if (pdfDoc) {
      await pdfDoc.cleanup().catch(() => {});
    }
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Synthesizes a high-contrast kneeboard brief image if offline or PDF is unavailable.
 * Generates standard DCS 3:4 kneeboard proportion (1024x1365).
 */
export function generateSyntheticKneeboardPage(
  plan: FlightPlanDetail,
  theme: PdfExportTheme = 'dark'
): string {
  const width = 1024;
  const height = 1365;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const isDark = theme === 'dark';
  const palette = isDark
    ? {
        bg: '#0c0a09',
        border: '#f59e0b',
        headerBg: '#181614',
        headerText: '#fbbf24',
        panelBg: '#181614',
        accentText: '#fbbf24',
        mutedText: '#a8a29e',
        headingText: '#f59e0b',
        tableHeader: '#fbbf24',
        divider: '#3a3530',
        rowText: '#e7e5e4',
        footerText: '#78716c',
      }
    : {
        bg: '#ffffff',
        border: '#0f172a',
        headerBg: '#0f172a',
        headerText: '#ffffff',
        panelBg: '#f1f5f9',
        accentText: '#0f172a',
        mutedText: '#475569',
        headingText: '#0284c7',
        tableHeader: '#0f172a',
        divider: '#cbd5e1',
        rowText: '#1e293b',
        footerText: '#64748b',
      };

  // Background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);

  // Border & Header Box
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, width - 40, height - 40);

  ctx.fillStyle = palette.headerBg;
  ctx.fillRect(20, 20, width - 40, 70);

  // Header Text
  ctx.fillStyle = palette.headerText;
  ctx.font = 'bold 30px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText(`GTFO FLIGHT PLAN // ${getFlightPlanPrefix(plan)}`, 40, 66);

  // Metadata Panel
  ctx.fillStyle = palette.panelBg;
  ctx.fillRect(40, 110, width - 80, 220);

  ctx.fillStyle = palette.accentText;
  ctx.font = 'bold 20px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText(`CALLSIGN:   ${plan.callsign || 'N/A'}`, 60, 145);
  ctx.fillText(
    `AIRFRAME:   ${plan.airframe?.name || 'N/A'} (${plan.airframe?.dcs_entity || 'N/A'})`,
    60,
    180
  );
  ctx.fillText(`SQUADRON:   ${plan.squadron?.name || 'N/A'}`, 60, 215);
  ctx.fillText(`DEPARTURE:  ${plan.departure_airfield || 'N/A'}`, 60, 250);
  ctx.fillText(`ARRIVAL:    ${plan.destination_airfield || 'N/A'}`, 60, 285);

  ctx.fillStyle = palette.mutedText;
  ctx.font = '18px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText(`MISSION:    ${plan.mission?.name || 'Independent'}`, 540, 145);
  ctx.fillText(`SORTIE:     ${plan.sortie?.name || 'Sortie 1'}`, 540, 180);
  ctx.fillText(`LAUNCH:     ${plan.launch_time || 'ASAP'}`, 540, 215);
  ctx.fillText(`FUEL:       ${plan.fuel_amount || 'FULL'}`, 540, 250);
  ctx.fillText(`RULES:      ${plan.flight_rules || 'VFR'}`, 540, 285);

  // Waypoints Header
  ctx.fillStyle = palette.headingText;
  ctx.font = 'bold 22px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText('--- ROUTE WAYPOINTS ---', 40, 370);

  // Waypoints Table
  let y = 410;
  ctx.fillStyle = palette.tableHeader;
  ctx.font = 'bold 16px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText('IDX  NAME                 ALT (FT)   SPEED (KTS)  MGRS / COORDS', 40, y);
  y += 10;
  ctx.strokeStyle = palette.divider;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(40, y);
  ctx.lineTo(width - 40, y);
  ctx.stroke();
  y += 25;

  ctx.font = '15px "IBM Plex Mono", Consolas, monospace';
  const waypoints = plan.route_points || [];
  for (const wp of waypoints.slice(0, 18)) {
    const idxStr = String(wp.index).padEnd(5);
    const nameStr = (wp.name || 'WPT').slice(0, 20).padEnd(21);
    const altStr = `${wp.alt || 0}`.padStart(6).padEnd(11);
    const spdStr = `${wp.speed || 0}`.padStart(5).padEnd(13);
    const coords = wp.mgrs || `${wp.lat.toFixed(3)}, ${wp.lng.toFixed(3)}`;

    ctx.fillStyle = palette.rowText;
    ctx.fillText(`${idxStr}${nameStr}${altStr}${spdStr}${coords}`, 40, y);
    y += 24;
  }

  // Remarks Section
  if (plan.remarks) {
    y = Math.max(y + 30, 960);
    ctx.fillStyle = palette.headingText;
    ctx.font = 'bold 20px "IBM Plex Mono", Consolas, monospace';
    ctx.fillText('--- DISPATCH REMARKS ---', 40, y);
    y += 30;

    ctx.fillStyle = palette.mutedText;
    ctx.font = '16px "IBM Plex Mono", Consolas, monospace';
    ctx.fillText(plan.remarks.slice(0, 90), 40, y);
  }

  // Footer
  ctx.fillStyle = palette.footerText;
  ctx.font = '14px "IBM Plex Mono", Consolas, monospace';
  ctx.fillText('GENERATED BY GTFO COMPANION APP // KNEEBOARD DISPATCH SYSTEM', 40, height - 40);

  const dataUrl = canvas.toDataURL('image/png');
  return dataUrl.replace(/^data:image\/png;base64,/, '');
}

export interface ExportKneeboardResult {
  success: boolean;
  filePaths: string[];
  fileNames: string[];
  folderName: string;
  targetDirectory: string;
  pageCount: number;
  prefix: string;
  theme: PdfExportTheme;
}

export interface ExportKneeboardOptions {
  plan: FlightPlanDetail;
  baseUrl: string;
  customDcsPath?: string;
  customTargetDir?: string;
  theme?: PdfExportTheme;
  includeCharts?: boolean;
  chartIds?: number[] | null;
  selectedPages?: number[];
  routeMapPages?: Array<{ label: string; base64: string }>;
  firstChartPageNum?: number | null;
  preloadedPdfBytes?: Uint8Array | null;
  clearExistingFolderExports?: boolean;
  token?: string;
  onProgress?: (status: string) => void;
}

/**
 * Downloads the flight plan PDF (light or dark), converts all or selected pages into PNG images,
 * and installs them directly into the chosen folder (defaulting to Saved Games\DCS\Kneeboard\<aircraftFolder>\<prefix> - Page <N>.png).
 */
export async function exportFlightPlanKneeboardPages(
  options: ExportKneeboardOptions
): Promise<ExportKneeboardResult> {
  const {
    plan,
    baseUrl,
    customDcsPath,
    customTargetDir,
    theme = 'light',
    includeCharts,
    chartIds,
    selectedPages,
    routeMapPages,
    firstChartPageNum = null,
    preloadedPdfBytes,
    clearExistingFolderExports = false,
    token,
    onProgress,
  } = options;

  const prefix = getFlightPlanPrefix(plan);
  const aircraftFolder = plan.airframe?.dcs_entity || 'ALL';
  const rawPdfUrl = plan.download_urls?.pdf || getFlightPlanPdfUrl(baseUrl, plan.id, theme);
  const pdfUrl = appendPdfChartParams(appendPdfThemeParam(rawPdfUrl, theme), {
    includeCharts,
    chartIds,
  });

  let renderedPages: RenderedPdfPagePng[] = [];

  try {
    const bytes = preloadedPdfBytes || (await (async () => {
      onProgress?.(`Fetching ${theme === 'dark' ? 'dark mode ' : ''}PDF from portal...`);
      return await fetchPdfBytes(pdfUrl, token);
    })());

    onProgress?.('Rendering selected PDF pages to images...');
    renderedPages = await renderPdfPagesToPngBase64(bytes, {
      scale: 2.5,
      selectedPages,
      theme,
      onProgress: (curr, total, pageNum) => {
        onProgress?.(`Rendering page ${pageNum} (${curr} of ${total})...`);
      },
    });
  } catch (err) {
    console.warn('Failed to fetch/render remote PDF, synthesizing high-res kneeboard page:', err);
    onProgress?.('Creating fallback kneeboard dispatch image...');
    const synthPage = generateSyntheticKneeboardPage(plan, theme);
    if (synthPage) {
      renderedPages = [{ pageNum: 1, base64: synthPage }];
    } else {
      throw new Error(`Failed to produce kneeboard image: ${String(err)}`);
    }
  }

  if (renderedPages.length === 0) {
    throw new Error('PDF contained zero renderable pages.');
  }

  if (isTauriRuntime()) {
    try {
      const resolvedDir =
        customTargetDir?.trim() ||
        (await resolveAircraftKneeboardDirCommand(aircraftFolder, customDcsPath));
      if (clearExistingFolderExports) {
        onProgress?.('Clearing previous flight plan exports in folder...');
        await clearKneeboardExportsCommand({
          dcsSavedGamesPath: customDcsPath,
          targetDir: resolvedDir,
          clearExports: true,
          includeTempPdfs: false,
        });
      } else {
        await clearKneeboardExportsCommand({
          dcsSavedGamesPath: customDcsPath,
          targetDir: resolvedDir,
          planPrefix: prefix,
          extensions: ['png'],
          clearExports: true,
          includeTempPdfs: false,
        });
      }
    } catch (cleanupErr) {
      console.warn('Pre-export kneeboard cleanup skipped or partially locked:', cleanupErr);
    }
  }

  const finalPagesToSave: Array<{ base64: string; fileName: string }> = [];
  const mapsToInsert = Array.isArray(routeMapPages) ? routeMapPages : [];

  if (mapsToInsert.length > 0) {
    const beforeCharts: Array<{ base64: string }> = [];
    const chartAndAfter: Array<{ base64: string }> = [];

    for (const page of renderedPages) {
      if (firstChartPageNum != null && page.pageNum >= firstChartPageNum) {
        chartAndAfter.push(page);
      } else {
        beforeCharts.push(page);
      }
    }

    const ordered = [...beforeCharts, ...mapsToInsert, ...chartAndAfter];
    const padWidth = ordered.length >= 10 ? 2 : 1;
    ordered.forEach((entry, idx) => {
      const numLabel = String(idx + 1).padStart(padWidth, '0');
      finalPagesToSave.push({
        base64: entry.base64,
        fileName: `${prefix} - Page ${numLabel}.png`,
      });
    });
  } else {
    const padWidth = renderedPages.length >= 10 ? 2 : 1;
    for (const page of renderedPages) {
      const numLabel = String(page.pageNum).padStart(padWidth, '0');
      finalPagesToSave.push({
        base64: page.base64,
        fileName: `${prefix} - Page ${numLabel}.png`,
      });
    }
  }

  onProgress?.(`Saving ${finalPagesToSave.length} kneeboard image(s) to folder...`);

  const installedFilePaths: string[] = [];
  const installedFileNames: string[] = [];

  for (const page of finalPagesToSave) {
    const savedPath = await installAircraftKneeboardPageCommand(
      aircraftFolder,
      page.fileName,
      page.base64,
      true,
      customDcsPath,
      customTargetDir
    );

    installedFilePaths.push(savedPath);
    installedFileNames.push(page.fileName);
  }

  const firstPath = installedFilePaths[0] || '';
  const lastSlash = Math.max(firstPath.lastIndexOf('\\'), firstPath.lastIndexOf('/'));
  const targetDirectory =
    lastSlash !== -1
      ? firstPath.substring(0, lastSlash)
      : customTargetDir?.trim() || `Saved Games\\DCS\\Kneeboard\\${aircraftFolder}`;

  return {
    success: true,
    filePaths: installedFilePaths,
    fileNames: installedFileNames,
    folderName: aircraftFolder,
    targetDirectory,
    pageCount: installedFilePaths.length,
    prefix,
    theme,
  };
}
