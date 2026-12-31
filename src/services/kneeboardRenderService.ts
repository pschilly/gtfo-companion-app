import React from 'react';
import { createRoot } from 'react-dom/client';
import html2canvas from 'html2canvas-pro';
import { PDFDocument } from 'pdf-lib';
import { invoke } from '@tauri-apps/api/core';
import {
  KneeboardAirfieldChart,
  KneeboardDataPayload,
  KneeboardPageDescriptor,
  KneeboardStandardPage,
  KneeboardTheme,
} from '../types/kneeboard';
import { FlightPlanDetail } from '../types';
import {
  buildKneeboardPageList,
  KneeboardPageRenderer,
} from '../components/kneeboard/KneeboardPageRenderer';
import {
  KNEEBOARD_PAGE_HEIGHT,
  KNEEBOARD_PAGE_WIDTH,
} from '../components/kneeboard/KneeboardTheme';
import {
  installAircraftKneeboardPageCommand,
  normalizeCompanionBaseUrl,
  openPdfBytesExternalViewer,
  resolveAircraftKneeboardDirCommand,
} from './flightPlanService';
import {
  ExportKneeboardResult,
  generateSyntheticKneeboardPage,
  getFlightPlanPrefix,
  uint8ArrayToBase64,
} from './pdfKneeboardService';
import {
  clearKneeboardExportsCommand,
  isTauriRuntime,
  resolveBrowserAuthToken,
  sendPortalApiRequest,
} from './tauriBridge';
import { RouteScreenshotChunk } from '../views/campaigns/map/mapScreenshot';
import { resolveStandardPageImageDataUrl } from './efbStandardPageService';

export interface FlightPlanKneeboardDataResponse {
  success: boolean;
  kneeboard: KneeboardDataPayload;
}

const chartDataUrlCache = new Map<string, string>();

/**
 * Fetches structured JSON kneeboard data for client-side React rendering.
 */
export async function fetchFlightPlanKneeboardData(
  baseUrl: string,
  idOrIdentifier: string | number,
  token?: string,
  options?: {
    includeCharts?: boolean;
    chartIds?: number[] | null;
    includeChartBase64?: boolean;
  }
): Promise<KneeboardDataPayload> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const url = new URL(`${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/kneeboard-data`);

  if (options?.includeCharts === false) {
    url.searchParams.set('include_charts', '0');
  } else if (Array.isArray(options?.chartIds)) {
    url.searchParams.set('chart_ids', options.chartIds.join(','));
  }

  if (options?.includeChartBase64) {
    url.searchParams.set('include_chart_base64', '1');
  }

  const res = await sendPortalApiRequest<FlightPlanKneeboardDataResponse>(
    url.toString(),
    'GET',
    undefined,
    token
  );

  if (!res?.kneeboard) {
    throw new Error('Kneeboard data response did not include a payload.');
  }

  return res.kneeboard;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image blob as data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Resolves an airfield chart image into a CORS-safe data URI so html2canvas-pro can capture it
 * without tainting the canvas. Results are cached in memory per chart id & updated_at/url.
 */
export async function resolveChartImageDataUrl(
  chart: KneeboardAirfieldChart,
  baseUrl: string,
  token?: string
): Promise<string | null> {
  if (chart.image_base64) {
    return chart.image_base64;
  }

  const cacheKey = `${chart.id}:${chart.updated_at || chart.url || ''}`;
  const cached = chartDataUrlCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const proxyUrl = `${cleanBase}/airbase-charts/${chart.id}/image`;
  const mime = chart.mime_type || 'image/png';

  if (isTauriRuntime()) {
    if (chart.url) {
      try {
        const b64 = await invoke<string>('fetch_portal_binary', {
          endpointUrl: chart.url,
          accessToken: null,
        });
        if (b64 && b64.length > 0) {
          const dataUrl = `data:${mime};base64,${b64}`;
          chartDataUrlCache.set(cacheKey, dataUrl);
          return dataUrl;
        }
      } catch {
        // Fall through to authenticated API proxy
      }
    }

    try {
      const b64 = await invoke<string>('fetch_portal_binary', {
        endpointUrl: proxyUrl,
        accessToken: token || null,
      });
      if (b64 && b64.length > 0) {
        const dataUrl = `data:${mime};base64,${b64}`;
        chartDataUrlCache.set(cacheKey, dataUrl);
        return dataUrl;
      }
    } catch {
      return chart.url || null;
    }
  }

  // Browser runtime: use authenticated CORS-safe proxy first
  try {
    const headers: Record<string, string> = {};
    const effectiveToken = resolveBrowserAuthToken(token);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(proxyUrl, { headers });
    if (resp.ok) {
      const blob = await resp.blob();
      const dataUrl = await blobToDataUrl(blob);
      chartDataUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    }
  } catch {
    // Fall back to direct URL
  }

  return chart.url || null;
}

function nextAnimationFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });
}

async function waitForImagesLoaded(container: HTMLElement, timeoutMs = 8000): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  if (imgs.length === 0) return;

  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, timeoutMs);
        const done = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      });
    })
  );
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode kneeboard page canvas as PNG.'));
        return;
      }
      blob
        .arrayBuffer()
        .then((buf) => resolve(new Uint8Array(buf)))
        .catch(reject);
    }, 'image/png');
  });
}

export interface RenderedClientKneeboardPage {
  pageNum: number;
  title: string;
  bytes: Uint8Array;
  base64: string;
}

export interface RenderKneeboardPagesOptions {
  data: KneeboardDataPayload;
  allPages: KneeboardPageDescriptor[];
  selectedPageIndices?: number[];
  theme: KneeboardTheme;
  scale?: number;
  baseUrl: string;
  token?: string;
  onProgress?: (current: number, total: number, title: string) => void;
}

/**
 * Renders selected kneeboard pages offscreen via React + html2canvas-pro at crisp HiDPI resolution.
 * Reuses pre-captured RouteScreenshotChunk bytes directly for route_map pages.
 */
export async function renderKneeboardPagesToPngs(
  options: RenderKneeboardPagesOptions
): Promise<RenderedClientKneeboardPage[]> {
  const {
    data,
    allPages,
    selectedPageIndices,
    theme,
    scale = 2,
    baseUrl,
    token,
    onProgress,
  } = options;

  const targetIndices =
    selectedPageIndices && selectedPageIndices.length > 0
      ? Array.from(
          new Set(selectedPageIndices.filter((i) => i >= 0 && i < allPages.length))
        ).sort((a, b) => a - b)
      : allPages.map((_, idx) => idx);

  if (targetIndices.length === 0) {
    throw new Error('No valid kneeboard pages selected to render.');
  }

  // Pre-fetch CORS-safe data URIs for any selected airfield charts
  const chartSrcOverrides: Record<number, string> = {};
  const chartPagesToLoad = targetIndices
    .map((idx) => allPages[idx])
    .filter((p): p is KneeboardPageDescriptor & { chart: KneeboardAirfieldChart } =>
      Boolean(p.kind === 'chart' && p.chart)
    );

  if (chartPagesToLoad.length > 0) {
    onProgress?.(0, targetIndices.length, 'Loading airfield chart images...');
    await Promise.all(
      chartPagesToLoad.map(async (p) => {
        const resolved = await resolveChartImageDataUrl(p.chart, baseUrl, token);
        if (resolved) {
          chartSrcOverrides[p.chart.id] = resolved;
        }
      })
    );
  }

  // Pre-fetch CORS-safe data URIs for any selected image-type EFB standard pages
  const standardSrcOverrides: Record<number, string> = {};
  const standardImagePagesToLoad = targetIndices
    .map((idx) => allPages[idx])
    .filter(
      (p): p is KneeboardPageDescriptor & { standardPage: KneeboardStandardPage } =>
        Boolean(p.kind === 'standard' && p.standardPage && p.standardPage.page_type === 'image')
    );

  if (standardImagePagesToLoad.length > 0) {
    onProgress?.(0, targetIndices.length, 'Loading standard page images...');
    await Promise.all(
      standardImagePagesToLoad.map(async (p) => {
        const resolved = await resolveStandardPageImageDataUrl(p.standardPage, baseUrl, token);
        if (resolved) {
          standardSrcOverrides[p.standardPage.id] = resolved;
        }
      })
    );
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-20000px';
  host.style.top = '0px';
  host.style.width = `${KNEEBOARD_PAGE_WIDTH}px`;
  host.style.height = `${KNEEBOARD_PAGE_HEIGHT}px`;
  host.style.pointerEvents = 'none';
  host.style.overflow = 'hidden';
  host.style.zIndex = '-1';
  document.body.appendChild(host);

  const root = createRoot(host);
  const results: RenderedClientKneeboardPage[] = [];
  const bgColor = theme === 'dark' ? '#0c0a09' : '#ffffff';

  try {
    for (let i = 0; i < targetIndices.length; i++) {
      const pageIndex = targetIndices[i];
      const page = allPages[pageIndex];
      onProgress?.(i + 1, targetIndices.length, page.title);

      if (page.kind === 'route_map' && page.routeMapChunk) {
        results.push({
          pageNum: pageIndex + 1,
          title: page.title,
          bytes: page.routeMapChunk.bytes,
          base64: uint8ArrayToBase64(page.routeMapChunk.bytes),
        });
        continue;
      }

      root.render(
        React.createElement(KneeboardPageRenderer, {
          page,
          data,
          pages: allPages,
          pageIndex,
          theme,
          chartSrcOverrides,
          standardSrcOverrides,
        })
      );

      await nextAnimationFrames(3);
      await waitForImagesLoaded(host);
      await nextAnimationFrames(2);

      const canvas = await html2canvas(host, {
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: bgColor,
        width: KNEEBOARD_PAGE_WIDTH,
        height: KNEEBOARD_PAGE_HEIGHT,
        windowWidth: KNEEBOARD_PAGE_WIDTH,
        windowHeight: KNEEBOARD_PAGE_HEIGHT,
        scale,
      });

      const bytes = await canvasToPngBytes(canvas);
      canvas.width = 0;
      canvas.height = 0;

      results.push({
        pageNum: pageIndex + 1,
        title: page.title,
        bytes,
        base64: uint8ArrayToBase64(bytes),
      });
    }

    return results;
  } finally {
    root.unmount();
    host.remove();
  }
}

/**
 * Assembles rendered PNG kneeboard pages into a single A4 portrait PDF document via pdf-lib.
 */
export async function buildKneeboardPdfFromPngPages(
  pngPages: Uint8Array[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const pageWidth = 595.28;
  const pageHeight = 841.89;

  for (const bytes of pngPages) {
    const embedded = await pdfDoc.embedPng(bytes);
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const scale = Math.min(pageWidth / embedded.width, pageHeight / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;
    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  return new Uint8Array(await pdfDoc.save());
}

export interface ExportClientKneeboardOptions {
  plan: FlightPlanDetail;
  data?: KneeboardDataPayload | null;
  allPages?: KneeboardPageDescriptor[];
  selectedPageIndices?: number[];
  routeMapChunks?: RouteScreenshotChunk[];
  baseUrl: string;
  customDcsPath?: string;
  customTargetDir?: string;
  theme: KneeboardTheme;
  clearExistingFolderExports?: boolean;
  token?: string;
  onProgress?: (status: string) => void;
}

/**
 * Client-side React kneeboard export pipeline: renders selected pages directly to crisp PNGs
 * and installs them into the target DCS Kneeboard folder without server-side DomPDF.
 */
export async function exportClientKneeboardPages(
  options: ExportClientKneeboardOptions
): Promise<ExportKneeboardResult> {
  const {
    plan,
    customDcsPath,
    customTargetDir,
    theme,
    baseUrl,
    token,
    clearExistingFolderExports = false,
    routeMapChunks = [],
    onProgress,
  } = options;

  const prefix = getFlightPlanPrefix(plan);
  const aircraftFolder = plan.airframe?.dcs_entity || 'ALL';

  let renderedPages: Array<{ pageNum: number; base64: string }> = [];

  try {
    let kneeboardData = options.data;
    if (!kneeboardData) {
      onProgress?.('Fetching kneeboard data from portal...');
      kneeboardData = await fetchFlightPlanKneeboardData(
        baseUrl,
        plan.id || plan.identifier,
        token
      );
    }

    const pages =
      options.allPages && options.allPages.length > 0
        ? options.allPages
        : buildKneeboardPageList(kneeboardData, {
            includeCharts: true,
            routeMapChunks,
          });

    const pngs = await renderKneeboardPagesToPngs({
      data: kneeboardData,
      allPages: pages,
      selectedPageIndices: options.selectedPageIndices,
      theme,
      scale: 2,
      baseUrl,
      token,
      onProgress: (curr, total, title) => {
        onProgress?.(
          curr > 0
            ? `Rendering page ${curr}/${total}: ${title}...`
            : title
        );
      },
    });

    renderedPages = pngs.map((p, idx) => ({
      pageNum: idx + 1,
      base64: p.base64,
    }));
  } catch (err) {
    console.warn('Client kneeboard render failed, synthesizing fallback kneeboard page:', err);
    onProgress?.('Creating fallback kneeboard dispatch image...');
    const synthPage = generateSyntheticKneeboardPage(plan, theme);
    if (synthPage) {
      renderedPages = [{ pageNum: 1, base64: synthPage }];
    } else {
      throw new Error(`Failed to produce kneeboard image: ${String(err)}`);
    }
  }

  if (renderedPages.length === 0) {
    throw new Error('Zero kneeboard pages were rendered.');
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

  const padWidth = renderedPages.length >= 10 ? 2 : 1;
  onProgress?.(`Saving ${renderedPages.length} kneeboard image(s) to folder...`);

  const installedFilePaths: string[] = [];
  const installedFileNames: string[] = [];

  for (const page of renderedPages) {
    const numLabel = String(page.pageNum).padStart(padWidth, '0');
    const fileName = `${prefix} - Page ${numLabel}.png`;
    const savedPath = await installAircraftKneeboardPageCommand(
      aircraftFolder,
      fileName,
      page.base64,
      true,
      customDcsPath,
      customTargetDir
    );
    installedFilePaths.push(savedPath);
    installedFileNames.push(fileName);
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

/**
 * Convenience helper for 1-click PDF viewing: fetches /kneeboard-data, renders all pages client-side,
 * bundles them into an A4 PDF via pdf-lib, and opens the PDF in the configured external viewer or tab.
 */
export async function generateAndOpenClientKneeboardPdf(options: {
  baseUrl: string;
  planId: string | number;
  fileName: string;
  theme: KneeboardTheme;
  token?: string;
  viewerPath?: string;
}): Promise<string> {
  const { baseUrl, planId, fileName, theme, token, viewerPath } = options;
  const data = await fetchFlightPlanKneeboardData(baseUrl, planId, token);
  const pages = buildKneeboardPageList(data, { includeCharts: true });
  const pngs = await renderKneeboardPagesToPngs({
    data,
    allPages: pages,
    theme,
    scale: 2,
    baseUrl,
    token,
  });
  const pdfBytes = await buildKneeboardPdfFromPngPages(pngs.map((p) => p.bytes));
  return await openPdfBytesExternalViewer(pdfBytes, fileName, viewerPath);
}
