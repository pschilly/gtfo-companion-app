import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { EMPTY_MANIFEST, STATIC_CONFIG } from '../config/constants';
import {
  buildFallbackMemberProfile,
  formatRoutePresetToLuaSnippet,
  generateKneeboardSvgCard,
  normalizeMemberPortalProfile,
} from '../data/portalData';
import {
  AssetCategory,
  AssetItem,
  AssetManifest,
  AtcFlightPlanPackage,
  AtcKneeboardItem,
  CompanionPermissions,
  DcsDtcData,
  DcsEnvironmentInfo,
  DcsExecutableInfo,
  DcsLaunchResult,
  DcsLaunchStatusEvent,
  DcsNicknameInfo,
  SrsAudioConfig,
  SrsAudioDevice,
  SrsRuntimeSnapshot,
  SrsRxActivityEvent,
  SrsServerStatusEvent,
  ClearKneeboardExportsResult,
  ClearReplayCacheResult,
  DetectedPdfViewer,
  KneeboardExportStats,
  ReplayCacheStats,
  ReplayDownloadResult,
  TacviewDetectionResult,
  DiscordUserSession,
  DownloadProgressEvent,
  InstalledAssetRecord,
  IntegrityCheckResult,
  ManualDownloadResult,
  MemberPortalProfile,
  RequiredTier,
  RequirementLevel,
  RouteToolPresetData,
  UserTier,
} from '../types';

export interface RoutePresetManifestInfo {
  filePath: string;
  exists: boolean;
  presetNames: string[];
  rawContent: string;
}

export interface RoutePresetMergeResult {
  filePath: string;
  action: 'created' | 'appended' | 'updated' | string;
  presetNames: string[];
  rawContent: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isWebRuntime(): boolean {
  return !isTauriRuntime();
}

export function buildWebPortalHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: 'application/json',
    'X-Companion-Client': 'web',
    'X-Companion-Version': STATIC_CONFIG.appVersion,
    'X-Companion-Platform': 'browser',
    ...extra,
  };
}

const BROWSER_PORTAL_TOKEN_KEY = 'gtfo_portal_token_v1';
const PENDING_WEB_PATH_KEY = 'gtfo_pending_web_path_v1';

type UnauthorizedListener = (reason: string) => void;
const unauthorizedListeners = new Set<UnauthorizedListener>();
let lastUnauthorizedAt = 0;

export function onPortalUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function notifyPortalUnauthorized(reason = 'Session expired or revoked (HTTP 401).'): void {
  const now = Date.now();
  if (now - lastUnauthorizedAt < 2000) {
    return;
  }
  lastUnauthorizedAt = now;
  unauthorizedListeners.forEach((listener) => {
    try {
      listener(reason);
    } catch {
      // ignore listener errors
    }
  });
}

export function isUnauthorizedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\bHTTP\s+401\b/i.test(msg) || /\bUnauthenticated\b/i.test(msg);
}

export function getBrowserPortalToken(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const persisted = window.localStorage?.getItem(BROWSER_PORTAL_TOKEN_KEY);
    if (persisted && persisted.trim()) {
      return persisted.trim();
    }
    const legacySession = window.sessionStorage?.getItem(BROWSER_PORTAL_TOKEN_KEY);
    if (legacySession && legacySession.trim()) {
      const token = legacySession.trim();
      try {
        window.localStorage?.setItem(BROWSER_PORTAL_TOKEN_KEY, token);
        window.sessionStorage?.removeItem(BROWSER_PORTAL_TOKEN_KEY);
      } catch {
        // ignore storage quota errors
      }
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

export function setBrowserPortalToken(token: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  const trimmed = token.trim();
  if (!trimmed) return;
  try {
    window.localStorage?.setItem(BROWSER_PORTAL_TOKEN_KEY, trimmed);
    window.sessionStorage?.removeItem(BROWSER_PORTAL_TOKEN_KEY);
  } catch {
    try {
      window.sessionStorage?.setItem(BROWSER_PORTAL_TOKEN_KEY, trimmed);
    } catch {
      // ignore storage quota errors
    }
  }
}

export function clearBrowserPortalToken(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage?.removeItem(BROWSER_PORTAL_TOKEN_KEY);
  } catch {
    // ignore
  }
  try {
    window.sessionStorage?.removeItem(BROWSER_PORTAL_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function resolveBrowserAuthToken(explicitToken?: string | null): string | undefined {
  const stored = getBrowserPortalToken();
  if (stored) {
    return stored;
  }
  if (explicitToken && explicitToken.trim()) {
    return explicitToken.trim();
  }
  return undefined;
}

function normalizePortalAuthBaseUrl(rawUrl?: string): string {
  const url = (rawUrl || STATIC_CONFIG.portalBaseUrl)
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/manifest$/i, '');
  if (!url) {
    return 'https://members.globaltaskforceoverlord.org/api/v1/companion';
  }
  if (url.includes('/api/v1/companion')) {
    return url;
  }
  return `${url}/api/v1/companion`;
}

export interface PortalAuthExchangeResult {
  hasToken: boolean;
  expiresAt?: string | null;
  tier?: UserTier | string | null;
  roleIds?: string[];
  serverNickname?: string | null;
  discordId?: string | null;
  permissions?: CompanionPermissions | null;
}

export interface PortalTokenRefreshResult {
  hasToken: boolean;
  expiresAt?: string | null;
}

export interface PortalTokenStatusResult {
  hasToken: boolean;
}

export function detectClientTimezone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof tz === 'string' && tz.trim() ? tz.trim() : null;
  } catch {
    return null;
  }
}

export async function exchangeDiscordTokenForPortalToken(
  portalBaseUrl: string,
  discordAccessToken: string
): Promise<PortalAuthExchangeResult> {
  const timezone = detectClientTimezone();

  if (isTauriRuntime()) {
    return await invoke<PortalAuthExchangeResult>('exchange_discord_token_for_portal_token', {
      portalBaseUrl,
      discordAccessToken,
      deviceName: 'GTFO Companion Desktop',
      timezone,
    });
  }

  const base = normalizePortalAuthBaseUrl(portalBaseUrl);
  const resp = await fetch(`${base}/auth/discord`, {
    method: 'POST',
    headers: buildWebPortalHeaders({
      'Content-Type': 'application/json',
    }),
    body: JSON.stringify({
      discord_access_token: discordAccessToken,
      device_name: import.meta.env.DEV ? 'GTFO Companion Web Dev' : 'GTFO Companion Web',
      ...(timezone ? { timezone } : {}),
    }),
  });

  const bodyText = await resp.text();
  if (!resp.ok) {
    let msg = bodyText;
    try {
      const errJson = JSON.parse(bodyText);
      msg = errJson.error || errJson.message || bodyText;
    } catch {
      // ignore
    }
    throw new Error(`HTTP ${resp.status}: ${msg}`);
  }

  const data = JSON.parse(bodyText) as Record<string, unknown>;
  const token = typeof data.token === 'string' ? data.token.trim() : '';
  if (!token) {
    throw new Error('Portal auth response did not include a token.');
  }

  setBrowserPortalToken(token);
  const userObj = (data.user || {}) as Record<string, unknown>;

  return {
    hasToken: true,
    expiresAt: typeof data.expires_at === 'string' ? data.expires_at : null,
    tier: typeof userObj.tier === 'string' ? userObj.tier : null,
    roleIds: Array.isArray(userObj.role_ids) ? userObj.role_ids.map(String) : [],
    serverNickname: typeof userObj.server_nickname === 'string' ? userObj.server_nickname : null,
    discordId: typeof userObj.discord_id === 'string' ? userObj.discord_id : null,
    permissions: (data.permissions as CompanionPermissions | undefined) ?? null,
  };
}

export async function refreshPortalTokenCommand(
  portalBaseUrl: string
): Promise<PortalTokenRefreshResult> {
  const timezone = detectClientTimezone();

  if (isTauriRuntime()) {
    try {
      return await invoke<PortalTokenRefreshResult>('refresh_portal_token', {
        portalBaseUrl,
        timezone,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
      if (err instanceof Error) {
        throw err;
      }
      const message = typeof err === 'string' && err.trim() ? err : String(err || 'Portal request failed.');
      throw new Error(message);
    }
  }

  const currentToken = getBrowserPortalToken();
  if (!currentToken) {
    throw new Error('HTTP 401: No stored portal token available to refresh.');
  }

  const base = normalizePortalAuthBaseUrl(portalBaseUrl);
  const headers = buildWebPortalHeaders({
    Authorization: `Bearer ${currentToken}`,
  });
  if (timezone) {
    headers['Content-Type'] = 'application/json';
  }
  const resp = await fetch(`${base}/auth/refresh`, {
    method: 'POST',
    headers,
    ...(timezone ? { body: JSON.stringify({ timezone }) } : {}),
  });

  const bodyText = await resp.text();
  if (!resp.ok) {
    if (resp.status === 401) {
      clearBrowserPortalToken();
      notifyPortalUnauthorized('Portal session expired (HTTP 401).');
    }
    throw new Error(`HTTP ${resp.status}: ${bodyText}`);
  }

  const data = JSON.parse(bodyText) as Record<string, unknown>;
  const token = typeof data.token === 'string' ? data.token.trim() : '';
  if (!token) {
    throw new Error('Portal refresh response did not include a token.');
  }

  setBrowserPortalToken(token);
  return {
    hasToken: true,
    expiresAt: typeof data.expires_at === 'string' ? data.expires_at : null,
  };
}

export async function logoutPortalSessionCommand(portalBaseUrl: string): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('logout_portal_session', { portalBaseUrl });
    } catch {
      // best-effort logout
    }
    return;
  }

  const currentToken = getBrowserPortalToken();
  if (currentToken) {
    try {
      const base = normalizePortalAuthBaseUrl(portalBaseUrl);
      await fetch(`${base}/auth/logout`, {
        method: 'POST',
        headers: buildWebPortalHeaders({
          Authorization: `Bearer ${currentToken}`,
        }),
      });
    } catch {
      // best-effort logout
    }
  }

  clearBrowserPortalToken();
}

export async function getPortalTokenStatusCommand(): Promise<PortalTokenStatusResult> {
  if (isTauriRuntime()) {
    return await invoke<PortalTokenStatusResult>('get_portal_token_status');
  }

  return {
    hasToken: Boolean(getBrowserPortalToken()),
  };
}

export async function syncPortalSessionTimezone(portalBaseUrl: string): Promise<void> {
  const timezone = detectClientTimezone();
  if (!timezone) {
    return;
  }

  try {
    const base = normalizePortalAuthBaseUrl(portalBaseUrl);
    await sendPortalApiRequest(
      `${base}/auth/me?timezone=${encodeURIComponent(timezone)}`,
      'GET'
    );
  } catch {
    // best-effort timezone sync
  }
}

export async function detectDcsPaths(
  customOverride?: string,
  customWorldOverride?: string
): Promise<DcsEnvironmentInfo> {
  if (isTauriRuntime()) {
    return await invoke<DcsEnvironmentInfo>('detect_dcs_paths', {
      customOverride: customOverride || null,
      customWorldOverride: customWorldOverride || null,
    });
  }

  const defaultRoot = 'C:\\Users\\Pilot\\Saved Games';
  const dcsPath = `${defaultRoot}\\DCS`;
  const openbetaPath = `${defaultRoot}\\DCS.openbeta`;
  const defaultWorldRoot = 'C:\\Program Files\\Eagle Dynamics\\DCS World';
  const defaultWorldOpenBeta = 'C:\\Program Files\\Eagle Dynamics\\DCS World OpenBeta';
  const defaultSteam = 'C:\\Program Files (x86)\\Steam\\steamapps\\common\\DCSWorld';

  return {
    savedGamesRoot: defaultRoot,
    activeSavedGamesPath: customOverride || dcsPath,
    detectedCandidates: [
      {
        label: 'DCS (Saved Games)',
        path: dcsPath,
        exists: true,
        variant: 'release',
      },
      {
        label: 'DCS.openbeta (Legacy)',
        path: openbetaPath,
        exists: false,
        variant: 'openbeta',
      },
    ],
    activeWorldRootPath: customWorldOverride || defaultWorldRoot,
    detectedWorldCandidates: [
      {
        label: 'DCS World (Standard)',
        path: defaultWorldRoot,
        exists: true,
        variant: 'release',
      },
      {
        label: 'DCS World OpenBeta',
        path: defaultWorldOpenBeta,
        exists: false,
        variant: 'openbeta',
      },
      {
        label: 'DCS World (Steam)',
        path: defaultSteam,
        exists: false,
        variant: 'release',
      },
    ],
  };
}

function normalizeRemoteManifest(raw: Record<string, unknown>): AssetManifest {
  const rawList = Array.isArray(raw.assets)
    ? raw.assets
    : Array.isArray(raw.packages)
    ? raw.packages
    : [];

  const assets: AssetItem[] = rawList.map((item: Record<string, unknown>) => {
    const rawGallery = Array.isArray(item.previewGallery)
      ? item.previewGallery
      : Array.isArray(item.galleryUrls)
      ? item.galleryUrls
      : [];

    const previewGallery = rawGallery
      .map((g: unknown, idx: number) => {
        if (typeof g === 'string') {
          return { label: `Preview ${idx + 1}`, url: g };
        }
        if (g && typeof g === 'object') {
          const obj = g as Record<string, unknown>;
          return {
            label: String(obj.label || `Preview ${idx + 1}`),
            url: String(obj.url || ''),
          };
        }
        return null;
      })
      .filter((g): g is { label: string; url: string } => Boolean(g && g.url));

    const rawCategory = String(item.category || 'mod').toLowerCase();
    const category: AssetCategory =
      rawCategory === 'livery' ? 'livery' : rawCategory === 'tool' ? 'tool' : 'mod';

    const isExternal = Boolean(
      item.isExternal ||
        item.is_external ||
        item.sourceType === 'external' ||
        item.source_type === 'external' ||
        rawCategory === 'tool'
    );

    const externalUrl =
      item.externalUrl || item.external_url
        ? String(item.externalUrl || item.external_url)
        : undefined;

    const detectionPath =
      item.detectionPath || item.detection_path
        ? String(item.detectionPath || item.detection_path)
        : undefined;

    const rawTier = String(item.requiredTier || item.required_tier || 'community').toLowerCase();
    const requiredTier: RequiredTier = rawTier === 'core' ? 'core' : 'community';

    const rawReqLevel = String(
      item.requirementLevel || item.requirement_level || 'optional'
    ).toLowerCase();
    const requirementLevel: RequirementLevel =
      rawReqLevel === 'required_all' || rawReqLevel === 'required_core'
        ? (rawReqLevel as RequirementLevel)
        : 'optional';

    const rawTargetFolder = String(item.targetFolder || item.target_folder || '').replace(
      /[\\/]+$/,
      ''
    );

    const rawPrefixes = Array.isArray(item.githubPathPrefixes)
      ? item.githubPathPrefixes
      : Array.isArray(item.github_path_prefixes)
      ? item.github_path_prefixes
      : undefined;

    const rawAirframe =
      item.aircraftOrModule ?? item.aircraft ?? item.airframe ?? '';
    const airframeStr =
      typeof rawAirframe === 'string' ? rawAirframe.trim() : '';
    const isAgnostic =
      !airframeStr ||
      airframeStr.toLowerCase() === 'airframe agnostic' ||
      airframeStr.toLowerCase() === 'agnostic';
    const aircraftOrModule = isAgnostic ? '' : airframeStr;

    return {
      id: String(item.id || item.slug || ''),
      name: String(item.name || 'Unnamed Package'),
      description: String(item.description || item.shortDescription || ''),
      category,
      aircraftOrModule,
      version: String(item.version || '1.0.0'),
      author: String(item.author || 'GTFO Logistics'),
      imagePreviewUrl: String(
        item.imagePreviewUrl ||
          item.thumbnailUrl ||
          item.thumbnail_url ||
          STATIC_CONFIG.logoUrl
      ),
      previewGallery: previewGallery.length > 0 ? previewGallery : undefined,
      targetFolder: rawTargetFolder,
      installFolderName: String(item.installFolderName || item.install_folder_name || ''),
      githubRepo:
        item.githubRepo || item.github_repo
          ? String(item.githubRepo || item.github_repo)
          : undefined,
      githubBranch:
        item.githubBranch || item.github_branch
          ? String(item.githubBranch || item.github_branch)
          : undefined,
      githubPathPrefixes: rawPrefixes ? rawPrefixes.map((p: unknown) => String(p)) : undefined,
      fileCount:
        typeof item.fileCount === 'number'
          ? item.fileCount
          : typeof item.file_count === 'number'
          ? item.file_count
          : undefined,
      requiredTier,
      requirementLevel,
      downloadUrl: String(item.downloadUrl || item.download_url || ''),
      archiveSubfolder:
        item.archiveSubfolder ||
        item.archive_subfolder ||
        item.archivePathPrefix ||
        item.archive_path_prefix ||
        item.zipSubfolder ||
        item.zip_subfolder
          ? String(
              item.archiveSubfolder ||
                item.archive_subfolder ||
                item.archivePathPrefix ||
                item.archive_path_prefix ||
                item.zipSubfolder ||
                item.zip_subfolder
            )
          : undefined,
      sha256: String(item.sha256 || ''),
      fileSizeBytes: Number(item.fileSizeBytes ?? item.file_size_bytes ?? 0),
      updatedAt: String(
        item.updatedAt || item.releasedAt || item.released_at || new Date().toISOString()
      ),
      changelog: Array.isArray(item.changelog)
        ? item.changelog.map((c: unknown) => String(c))
        : undefined,
      tags: Array.isArray(item.tags) ? item.tags.map((t: unknown) => String(t)) : undefined,
      featured: Boolean(item.featured),
      isExternal,
      externalUrl,
      detectionPath,
    };
  });

  const rawAnn = raw.announcement as Record<string, unknown> | null | undefined;
  const announcement =
    rawAnn && rawAnn.title && rawAnn.message
      ? {
          title: String(rawAnn.title),
          message: String(rawAnn.message),
          type: (rawAnn.type === 'warning' || rawAnn.type === 'tactical'
            ? rawAnn.type
            : 'info') as 'info' | 'warning' | 'tactical',
        }
      : undefined;

  return {
    schemaVersion: Number(raw.schemaVersion || 1),
    communityName: String(raw.communityName || 'Global Task Force Overlord'),
    manifestVersion: String(raw.manifestVersion || '1.0.0'),
    generatedAt: String(raw.generatedAt || new Date().toISOString()),
    announcement,
    assets,
  };
}

/**
 * Fetches the live asset manifest from https://members.globaltaskforceoverlord.org/api/v1/companion/manifest
 */
export async function fetchStaticManifest(
  portalApiBaseUrl?: string,
  accessToken?: string | null
): Promise<AssetManifest> {
  const cleanPortalBase = (portalApiBaseUrl || STATIC_CONFIG.portalBaseUrl).replace(/\/+$/, '');
  const url = `${cleanPortalBase}/manifest`;

  if (isTauriRuntime()) {
    try {
      const rawManifest = await invoke<Record<string, unknown>>('fetch_remote_manifest', {
        manifestUrl: url,
        accessToken: accessToken || null,
      });
      if (rawManifest && (Array.isArray(rawManifest.assets) || Array.isArray(rawManifest.packages))) {
        return normalizeRemoteManifest(rawManifest);
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
    }
    return JSON.parse(JSON.stringify(EMPTY_MANIFEST));
  }

  try {
    const headers = buildWebPortalHeaders();
    const effectiveToken = resolveBrowserAuthToken(accessToken);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const resp = await fetch(url, { cache: 'no-store', headers });
    if (resp.status === 401) {
      notifyPortalUnauthorized('Manifest request returned HTTP 401.');
    } else if (resp.ok) {
      const rawManifest = (await resp.json()) as Record<string, unknown>;
      if (rawManifest && (Array.isArray(rawManifest.assets) || Array.isArray(rawManifest.packages))) {
        return normalizeRemoteManifest(rawManifest);
      }
    }
  } catch {
    // ignore transient network errors
  }

  return JSON.parse(JSON.stringify(EMPTY_MANIFEST));
}

/**
 * Fetches Member Dossier from the GTFO Member Portal API:
 * GET https://members.globaltaskforceoverlord.org/api/v1/companion/member/{discordId}
 */
export async function fetchMemberPortalProfile(
  session: DiscordUserSession | null,
  effectiveTier: UserTier,
  portalApiBaseUrl: string
): Promise<{ profile: MemberPortalProfile; fromLiveApi: boolean }> {
  const discordId = session?.id;
  if (!discordId) {
    return {
      profile: buildFallbackMemberProfile(session, effectiveTier),
      fromLiveApi: false,
    };
  }

  const cleanBase = (portalApiBaseUrl || STATIC_CONFIG.portalBaseUrl).replace(/\/+$/, '');
  const endpoint = `${cleanBase}/member/${encodeURIComponent(discordId)}`;

  if (isTauriRuntime()) {
    try {
      const rawData = await invoke<Record<string, unknown>>('fetch_remote_member_profile', {
        endpointUrl: endpoint,
        accessToken: session?.accessToken || null,
      });
      if (rawData && (rawData.discordId || rawData.discord_id || rawData.callsign || rawData.grade)) {
        return {
          profile: normalizeMemberPortalProfile(rawData, session, effectiveTier),
          fromLiveApi: true,
        };
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
    }
    return {
      profile: buildFallbackMemberProfile(session, effectiveTier),
      fromLiveApi: false,
    };
  }

  try {
    const headers = buildWebPortalHeaders();
    const effectiveToken = resolveBrowserAuthToken(session?.accessToken);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }

    const resp = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(6000),
    });

    if (resp.status === 401) {
      notifyPortalUnauthorized('Member profile request returned HTTP 401.');
      return {
        profile: buildFallbackMemberProfile(session, effectiveTier),
        fromLiveApi: false,
      };
    }

    if (resp.ok) {
      const rawData = (await resp.json()) as Record<string, unknown>;
      if (rawData && (rawData.discordId || rawData.discord_id || rawData.callsign || rawData.grade)) {
        return {
          profile: normalizeMemberPortalProfile(rawData, session, effectiveTier),
          fromLiveApi: true,
        };
      }
    }
  } catch {
    // Endpoint temporarily unreachable
  }

  return {
    profile: buildFallbackMemberProfile(session, effectiveTier),
    fromLiveApi: false,
  };
}


/**
 * Installs a DTC file (.dtc native or .json DCS-DTC) into Saved Games\DCS\<targetSubfolder>\<fileName>
 */
export async function installAtcDtcFileCommand(
  dcsSavedGamesPath: string,
  dtc: DcsDtcData
): Promise<string> {
  const serializedContent = JSON.stringify(dtc.rawPayload, null, 2);
  if (isTauriRuntime()) {
    return await invoke<string>('install_dtc_file', {
      dcsSavedGamesPath,
      targetSubFolder: dtc.targetSubfolder,
      fileName: dtc.fileName,
      content: serializedContent,
    });
  }

  // Browser preview fallback
  return `${dcsSavedGamesPath}\\${dtc.targetSubfolder.replace(/\//g, '\\')}\\${dtc.fileName}`;
}

/**
 * Helper for browser preview mode to simulate DCS RouteToolPresets Lua merging
 */
function simulateBrowserLuaMerge(
  existingLua: string | null,
  presetName: string,
  luaSnippet: string
): { content: string; action: 'created' | 'appended' | 'updated'; presetNames: string[] } {
  const indented = luaSnippet
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n');

  let content = '';
  let action: 'created' | 'appended' | 'updated' = 'created';

  if (!existingLua || !existingLua.includes('presets')) {
    content = `presets = \n{\n${indented}\n} -- end of presets\n`;
    action = 'created';
  } else if (existingLua.includes(`["${presetName}"]`)) {
    const keyMarker = `["${presetName}"]`;
    const lines = existingLua.split('\n');
    let depth = 0;
    let startIdx = -1;
    let endIdx = -1;
    let seenBrace = false;

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();
      if (startIdx === -1 && depth === 1 && trimmed.startsWith(keyMarker)) {
        startIdx = i;
      }
      for (const ch of trimmed) {
        if (ch === '{') {
          depth++;
          if (startIdx !== -1 && depth >= 2) seenBrace = true;
        } else if (ch === '}') {
          depth = Math.max(0, depth - 1);
          if (startIdx !== -1 && seenBrace && depth === 1) {
            endIdx = i;
            break;
          }
        }
      }
      if (endIdx !== -1) break;
    }

    if (startIdx !== -1 && endIdx !== -1) {
      content = [
        ...lines.slice(0, startIdx),
        indented,
        ...lines.slice(endIdx + 1),
      ].join('\n');
      action = 'updated';
    } else {
      content = `presets = \n{\n${indented}\n} -- end of presets\n`;
      action = 'updated';
    }
  } else {
    const lines = existingLua.trimEnd().split('\n');
    let lastBraceIdx = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].trim().startsWith('}')) {
        lastBraceIdx = i;
        break;
      }
    }
    if (lastBraceIdx !== -1) {
      content =
        [
          ...lines.slice(0, lastBraceIdx),
          indented,
          ...lines.slice(lastBraceIdx),
        ].join('\n') + '\n';
      action = 'appended';
    } else {
      content = `presets = \n{\n${indented}\n} -- end of presets\n`;
      action = 'created';
    }
  }

  const presetNames: string[] = [];
  let depth = 0;
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (depth === 1 && trimmed.startsWith('["')) {
      const endQuote = trimmed.indexOf('"]', 2);
      if (endQuote !== -1) {
        const name = trimmed.slice(2, endQuote);
        if (!presetNames.includes(name)) {
          presetNames.push(name);
        }
      }
    }
    for (const ch of trimmed) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
    }
  }

  return { content, action, presetNames };
}

/**
 * Inspects a DCS theatre RouteToolPresets Lua manifest (`Saved Games\DCS\Config\RouteToolPresets\<theatre>.lua`)
 */
export async function inspectAtcRouteToolPresetsCommand(
  dcsSavedGamesPath: string,
  theatreFileName: string
): Promise<RoutePresetManifestInfo> {
  if (isTauriRuntime()) {
    return await invoke<RoutePresetManifestInfo>('inspect_route_tool_presets', {
      dcsSavedGamesPath,
      theatreFileName,
    });
  }

  const storageKey = `gtfo_sim_routetool_${theatreFileName}`;
  const existing = localStorage.getItem(storageKey);
  const filePath = `${dcsSavedGamesPath}\\Config\\RouteToolPresets\\${theatreFileName}`;

  if (!existing) {
    return {
      filePath,
      exists: false,
      presetNames: [],
      rawContent: '',
    };
  }

  const presetNames: string[] = [];
  let depth = 0;
  for (const line of existing.split('\n')) {
    const trimmed = line.trim();
    if (depth === 1 && trimmed.startsWith('["')) {
      const endQuote = trimmed.indexOf('"]', 2);
      if (endQuote !== -1) {
        const name = trimmed.slice(2, endQuote);
        if (!presetNames.includes(name)) presetNames.push(name);
      }
    }
    for (const ch of trimmed) {
      if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
    }
  }

  return {
    filePath,
    exists: true,
    presetNames,
    rawContent: existing,
  };
}

/**
 * Appends or updates a route preset inside `Saved Games\DCS\Config\RouteToolPresets\<theatre>.lua`
 * preserving all other user route presets in that theatre manifest.
 */
export async function mergeAtcRouteToolPresetCommand(
  dcsSavedGamesPath: string,
  preset: RouteToolPresetData
): Promise<RoutePresetMergeResult> {
  const theatreFileName = `${preset.theatre}.lua`;
  const luaSnippet = formatRoutePresetToLuaSnippet(preset);

  if (isTauriRuntime()) {
    return await invoke<RoutePresetMergeResult>('merge_route_tool_preset', {
      dcsSavedGamesPath,
      theatreFileName,
      presetName: preset.presetName,
      luaSnippet,
    });
  }

  const storageKey = `gtfo_sim_routetool_${theatreFileName}`;
  const existing = localStorage.getItem(storageKey);
  const merged = simulateBrowserLuaMerge(existing, preset.presetName, luaSnippet);
  localStorage.setItem(storageKey, merged.content);

  return {
    filePath: `${dcsSavedGamesPath}\\Config\\RouteToolPresets\\${theatreFileName}`,
    action: merged.action,
    presetNames: merged.presetNames,
    rawContent: merged.content,
  };
}

/**
 * Installs a Kneeboard card into `Saved Games\DCS\Kneeboard\<Aircraft>\<fileName>`
 */
export async function installAtcKneeboardCommand(
  dcsSavedGamesPath: string,
  pkg: AtcFlightPlanPackage,
  kneeboard: AtcKneeboardItem
): Promise<string> {
  const targetFolder =
    kneeboard.aircraftFolder === 'ALL'
      ? 'Kneeboard'
      : `Kneeboard\\${kneeboard.aircraftFolder}`;
  const svgContent = generateKneeboardSvgCard(pkg, kneeboard);

  if (isTauriRuntime()) {
    return await invoke<string>('install_atc_kneeboard', {
      dcsSavedGamesPath,
      targetFolder,
      fileName: kneeboard.fileName,
      svgContent,
    });
  }

  return `${dcsSavedGamesPath}\\${targetFolder}\\${kneeboard.fileName}`;
}

/**
 * Installs JF-17 Custom Airspace (.ini) directly into
 * <dcsWorldRootPath>\Mods\aircraft\JF-17\Customization\airspace\<fileName>
 */
export async function installJf17CustomAirspaceCommand(
  dcsWorldRootPath: string | undefined,
  fileName: string,
  content: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('install_jf17_custom_airspace', {
      dcsWorldRootPath: dcsWorldRootPath || null,
      fileName,
      content,
    });
  }

  const baseRoot = dcsWorldRootPath || 'C:\\Program Files\\Eagle Dynamics\\DCS World';
  const fullPath = `${baseRoot}\\Mods\\aircraft\\JF-17\\Customization\\airspace\\${fileName}`;
  localStorage.setItem(`gtfo_sim_jf17_airspace_${fileName}`, content);
  return fullPath;
}

/**
 * Gets the JF-17 Custom Airspace directory path for copying to clipboard
 */
export async function getJf17CustomAirspacePathCommand(
  dcsWorldRootPath?: string
): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('get_jf17_custom_airspace_path', {
      dcsWorldRootPath: dcsWorldRootPath || null,
    });
  }
  const baseRoot = dcsWorldRootPath || 'C:\\Program Files\\Eagle Dynamics\\DCS World';
  return `${baseRoot}\\Mods\\aircraft\\JF-17\\Customization\\airspace`;
}

export async function loadInstalledAssets(): Promise<InstalledAssetRecord[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<InstalledAssetRecord[]>('get_installed_assets');
    } catch {
      return [];
    }
  }
  const raw = localStorage.getItem('gtfo_installed_assets_v1');
  if (!raw) return [];
  try {
    return JSON.parse(raw) as InstalledAssetRecord[];
  } catch {
    return [];
  }
}

export async function scanExistingInstallations(
  dcsSavedGamesPath: string,
  assets: AssetItem[]
): Promise<InstalledAssetRecord[]> {
  if (isTauriRuntime()) {
    try {
      return await invoke<InstalledAssetRecord[]>('scan_existing_installations', {
        dcsSavedGamesPath,
        assets,
      });
    } catch {
      return [];
    }
  }
  return loadInstalledAssets();
}

export async function installAssetCommand(
  asset: AssetItem,
  dcsSavedGamesPath: string,
  verifyHash: boolean,
  onProgress?: (progress: DownloadProgressEvent) => void
): Promise<InstalledAssetRecord> {
  if (!isTauriRuntime()) {
    throw new Error(
      'File deployment into Saved Games\\DCS requires running the native desktop application.'
    );
  }

  let unlisten: UnlistenFn | null = null;
  try {
    if (onProgress) {
      unlisten = await listen<DownloadProgressEvent>('asset-download-progress', (event) => {
        if (event.payload.assetId === asset.id) {
          onProgress(event.payload);
        }
      });
    }
    return await invoke<InstalledAssetRecord>('install_asset', {
      asset,
      dcsSavedGamesPath,
      verifyHash,
    });
  } finally {
    if (unlisten) {
      unlisten();
    }
  }
}

export async function getDefaultDownloadDirCommand(): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('get_default_download_dir');
  }
  return 'C:\\Users\\Pilot\\Downloads';
}

export async function pickFolderCommand(
  initialPath?: string,
  title?: string
): Promise<string | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return await invoke<string | null>('pick_folder', {
    initialPath: initialPath || null,
    title: title || null,
  });
}

export async function saveBinaryFileCommand(
  targetPath: string,
  base64Content: string
): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error('Saving files directly to disk requires the desktop application.');
  }
  return await invoke<string>('save_binary_file', {
    targetPath,
    base64Content,
  });
}

export async function manualDownloadAssetCommand(
  asset: AssetItem,
  destinationDir: string,
  extractArchive: boolean,
  verifyHash: boolean,
  onProgress?: (progress: DownloadProgressEvent) => void
): Promise<ManualDownloadResult> {
  if (!isTauriRuntime()) {
    throw new Error(
      'Manual download to a local folder requires running the native desktop application.'
    );
  }

  let unlisten: UnlistenFn | null = null;
  try {
    if (onProgress) {
      unlisten = await listen<DownloadProgressEvent>(
        'asset-manual-download-progress',
        (event) => {
          if (event.payload.assetId === asset.id) {
            onProgress(event.payload);
          }
        }
      );
    }
    return await invoke<ManualDownloadResult>('manual_download_asset', {
      asset,
      destinationDir,
      extractArchive,
      verifyHash,
    });
  } finally {
    if (unlisten) {
      unlisten();
    }
  }
}

export async function uninstallAssetCommand(
  record: InstalledAssetRecord,
  dcsSavedGamesPath: string
): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error('Uninstalling local files requires running the native desktop application.');
  }
  await invoke('uninstall_asset', {
    assetId: record.assetId,
    installedPath: record.installedPath,
    dcsSavedGamesPath,
  });
}

export async function verifyAssetIntegrityCommand(
  record: InstalledAssetRecord,
  asset?: AssetItem | null,
  dcsSavedGamesPath?: string
): Promise<IntegrityCheckResult> {
  if (!isTauriRuntime()) {
    return {
      valid: true,
      missingFiles: [],
      modifiedFiles: [],
      checkedCount: record.extractedFiles.length,
    };
  }
  return await invoke<IntegrityCheckResult>('verify_asset_integrity', {
    installedPath: record.installedPath,
    extractedFiles: record.extractedFiles,
    asset: asset || null,
    dcsSavedGamesPath: dcsSavedGamesPath || null,
  });
}

export async function startDiscordOAuthCommand(): Promise<DiscordUserSession> {
  if (isTauriRuntime()) {
    return await invoke<DiscordUserSession>('start_discord_oauth', {
      clientId: STATIC_CONFIG.discordClientId,
      guildId: STATIC_CONFIG.discordGuildId,
      coreRoleId: STATIC_CONFIG.coreRoleId,
      communityRoleId: STATIC_CONFIG.communityRoleId,
      redirectPort: STATIC_CONFIG.oauthRedirectPort,
    });
  }

  // Browser OAuth2 redirect flow when running on Web / Vite dev server
  try {
    const pendingPath = `${window.location.pathname}${window.location.search}`;
    if (window.location.pathname && window.location.pathname !== '/') {
      window.sessionStorage?.setItem(PENDING_WEB_PATH_KEY, pendingPath);
    }
  } catch {
    // ignore storage errors
  }

  const stateBytes = new Uint8Array(16);
  crypto.getRandomValues(stateBytes);
  const oauthState = Array.from(stateBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    window.sessionStorage?.setItem('gtfo_oauth_state', oauthState);
  } catch {
    // ignore storage errors
  }

  const redirectUri = window.location.origin;
  const authUrl = `https://discord.com/oauth2/authorize?client_id=${
    STATIC_CONFIG.discordClientId
  }&response_type=token&state=${encodeURIComponent(oauthState)}&redirect_uri=${encodeURIComponent(
    redirectUri
  )}&scope=${encodeURIComponent('identify guilds guilds.members.read')}`;
  window.location.href = authUrl;
  return new Promise(() => {
    // Page navigates to Discord OAuth2
  });
}

export async function verifyDiscordAccessToken(accessToken: string): Promise<DiscordUserSession> {
  if (isTauriRuntime()) {
    return await invoke<DiscordUserSession>('verify_discord_token', {
      accessToken,
      guildId: STATIC_CONFIG.discordGuildId,
      coreRoleId: STATIC_CONFIG.coreRoleId,
      communityRoleId: STATIC_CONFIG.communityRoleId,
    });
  }

  const userResp = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!userResp.ok) {
    throw new Error(`Discord authentication failed (HTTP ${userResp.status}).`);
  }
  const userData = await userResp.json();

  const memberResp = await fetch(
    `https://discord.com/api/v10/users/@me/guilds/${STATIC_CONFIG.discordGuildId}/member`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  let isGuildMember = false;
  let roleIds: string[] = [];
  let serverNickname: string | null = null;
  let guildAvatarHash: string | null = null;

  if (memberResp.ok) {
    isGuildMember = true;
    const memberData = await memberResp.json();
    roleIds = Array.isArray(memberData.roles) ? memberData.roles : [];
    if (memberData.nick && typeof memberData.nick === 'string' && memberData.nick.trim()) {
      serverNickname = memberData.nick.trim();
    }
    if (memberData.avatar && typeof memberData.avatar === 'string' && memberData.avatar.trim()) {
      guildAvatarHash = memberData.avatar.trim();
    }
  }

  const hasCoreRole = roleIds.includes(STATIC_CONFIG.coreRoleId);
  const hasCommunityRole = roleIds.includes(STATIC_CONFIG.communityRoleId);

  const tier = hasCoreRole ? 'core' : hasCommunityRole ? 'community' : 'guest';

  const userAvatarHash =
    userData.avatar && typeof userData.avatar === 'string' && userData.avatar.trim()
      ? userData.avatar.trim()
      : null;
  const avatarUrl = userAvatarHash
    ? `https://cdn.discordapp.com/avatars/${userData.id}/${userAvatarHash}.png?size=128`
    : guildAvatarHash
    ? `https://cdn.discordapp.com/guilds/${STATIC_CONFIG.discordGuildId}/users/${userData.id}/avatars/${guildAvatarHash}.png?size=128`
    : null;

  return {
    id: userData.id,
    username: userData.username,
    globalName: userData.global_name || userData.username,
    discriminator: userData.discriminator || '0',
    avatarUrl,
    guildId: STATIC_CONFIG.discordGuildId,
    isGuildMember,
    roleIds,
    tier,
    accessToken,
    serverNickname,
    authenticatedAt: new Date().toISOString(),
  };
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isTauriRuntime()) {
    await invoke('open_external_url', { url });
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function openLocalPath(path: string): Promise<void> {
  if (!path) return;
  if (isTauriRuntime()) {
    await invoke('open_local_path', { path });
  } else {
    console.log('[Dev] openLocalPath:', path);
  }
}

export async function getDcsNicknameCommand(
  dcsSavedGamesPath: string
): Promise<DcsNicknameInfo> {
  if (isTauriRuntime()) {
    return await invoke<DcsNicknameInfo>('get_dcs_nickname', {
      dcsSavedGamesPath,
    });
  }

  // Browser/Mock fallback
  const mockSaved = localStorage.getItem('gtfo_mock_dcs_nicknames');
  if (mockSaved) {
    try {
      return JSON.parse(mockSaved);
    } catch {
      // ignore
    }
  }

  return {
    currentNickname: 'GTFO | Pilot',
    nicknames: ['GTFO | Pilot', 'Pilot'],
    filePath: `${dcsSavedGamesPath}\\Config\\nicknames.lua`,
    fileExists: true,
  };
}

export async function updateDcsNicknameCommand(
  newNickname: string,
  dcsSavedGamesPath: string
): Promise<DcsNicknameInfo> {
  if (isTauriRuntime()) {
    return await invoke<DcsNicknameInfo>('update_dcs_nickname', {
      newNickname,
      dcsSavedGamesPath,
    });
  }

  // Browser/Mock fallback
  const current = await getDcsNicknameCommand(dcsSavedGamesPath);
  const updatedList = [newNickname, ...current.nicknames.filter((n) => n !== newNickname)];
  const result: DcsNicknameInfo = {
    currentNickname: newNickname,
    nicknames: updatedList,
    filePath: current.filePath,
    fileExists: true,
  };
  localStorage.setItem('gtfo_mock_dcs_nicknames', JSON.stringify(result));
  return result;
}

export async function sendPortalApiRequest<T = any>(
  endpointUrl: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET',
  body?: any,
  accessToken?: string
): Promise<T> {
  if (isTauriRuntime()) {
    try {
      return await invoke<T>('send_portal_api_request', {
        endpointUrl,
        method,
        body: body || null,
        accessToken: accessToken || null,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        notifyPortalUnauthorized(String(err));
      }
      if (err instanceof Error) {
        throw err;
      }
      const message = typeof err === 'string' && err.trim() ? err : String(err || 'Portal request failed.');
      throw new Error(message);
    }
  }

  const headers = buildWebPortalHeaders();
  const effectiveToken = resolveBrowserAuthToken(accessToken);
  if (effectiveToken) {
    headers['Authorization'] = `Bearer ${effectiveToken}`;
  }
  if (body) {
    headers['Content-Type'] = 'application/json';
  }

  const resp = await fetch(endpointUrl, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

  if (!resp.ok) {
    if (resp.status === 401) {
      notifyPortalUnauthorized('Portal API returned HTTP 401.');
    }
    const errorText = await resp.text();
    try {
      const errJson = JSON.parse(errorText);
      const errMsg = errJson.message || errJson.error || `HTTP ${resp.status}`;
      throw new Error(resp.status === 401 ? `HTTP 401: ${errMsg}` : errMsg);
    } catch (parseErr) {
      if (parseErr instanceof Error && parseErr.message.startsWith('HTTP 401:')) {
        throw parseErr;
      }
      throw new Error(`HTTP ${resp.status}: ${errorText}`);
    }
  }

  return (await resp.json()) as T;
}

export function appendAppLogCommand(level: string, source: string, message: string): void {
  if (!isTauriRuntime()) return;
  invoke('append_app_log', { level, source, message }).catch(() => {});
}

export interface AppLogSnapshot {
  fileName: string;
  filePath: string;
  content: string;
  totalBytes: number;
  lineCount: number;
  truncated: boolean;
}

export async function getAppLogsDirCommand(): Promise<string> {
  if (!isTauriRuntime()) return '';
  return await invoke<string>('get_app_logs_dir');
}

export async function readAppLogCommand(maxBytes = 120000): Promise<AppLogSnapshot | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<AppLogSnapshot>('read_app_log', { maxBytes });
}

export async function detectInstalledPdfViewersCommand(): Promise<DetectedPdfViewer[]> {
  if (!isTauriRuntime()) return [];
  return await invoke<DetectedPdfViewer[]>('detect_installed_pdf_viewers');
}

export async function pickExecutableFileCommand(
  initialPath?: string,
  title?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<string | null>('pick_executable_file', {
    initialPath: initialPath || null,
    title: title || null,
  });
}

export async function detectTacviewInstallationCommand(): Promise<TacviewDetectionResult | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<TacviewDetectionResult>('detect_tacview_installation');
}

export async function downloadReplayFileCommand(options: {
  downloadUrl: string;
  fileName?: string | null;
  destinationDir?: string | null;
  accessToken?: string;
}): Promise<ReplayDownloadResult> {
  if (!isTauriRuntime()) {
    throw new Error('Saving replays directly to disk requires the desktop Companion App.');
  }
  return await invoke<ReplayDownloadResult>('download_replay_file', {
    downloadUrl: options.downloadUrl,
    fileName: options.fileName || null,
    destinationDir: options.destinationDir || null,
    accessToken: options.accessToken || null,
  });
}

export async function openReplayInTacviewCommand(options: {
  downloadUrl: string;
  fileName?: string | null;
  accessToken?: string;
  tacviewPath?: string | null;
  destinationDir?: string | null;
}): Promise<ReplayDownloadResult> {
  if (!isTauriRuntime()) {
    throw new Error('Opening replays directly in Tacview requires the desktop Companion App.');
  }
  return await invoke<ReplayDownloadResult>('open_replay_in_tacview', {
    downloadUrl: options.downloadUrl,
    fileName: options.fileName || null,
    accessToken: options.accessToken || null,
    tacviewPath: options.tacviewPath || null,
    destinationDir: options.destinationDir || null,
  });
}

export async function getReplayCacheStatsCommand(): Promise<ReplayCacheStats | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<ReplayCacheStats>('get_replay_cache_stats');
}

export async function clearReplayCacheCommand(): Promise<ClearReplayCacheResult> {
  if (!isTauriRuntime()) {
    return { deletedFiles: 0, freedBytes: 0, remainingFiles: 0 };
  }
  return await invoke<ClearReplayCacheResult>('clear_replay_cache');
}

export async function getKneeboardExportStatsCommand(
  dcsSavedGamesPath?: string | null,
  targetDir?: string | null
): Promise<KneeboardExportStats | null> {
  if (!isTauriRuntime()) return null;
  return await invoke<KneeboardExportStats>('get_kneeboard_export_stats', {
    dcsSavedGamesPath: dcsSavedGamesPath?.trim() || null,
    targetDir: targetDir?.trim() || null,
  });
}

export async function clearKneeboardExportsCommand(options: {
  dcsSavedGamesPath?: string | null;
  targetDir?: string | null;
  planPrefix?: string | null;
  extensions?: string[] | null;
  olderThanDays?: number | null;
  clearExports?: boolean;
  includeTempPdfs?: boolean;
} = {}): Promise<ClearKneeboardExportsResult> {
  if (!isTauriRuntime()) {
    return {
      deletedFiles: 0,
      freedBytes: 0,
      remainingFiles: 0,
      deletedTempPdfs: 0,
      freedTempBytes: 0,
    };
  }
  return await invoke<ClearKneeboardExportsResult>('clear_kneeboard_exports', {
    dcsSavedGamesPath: options.dcsSavedGamesPath?.trim() || null,
    targetDir: options.targetDir?.trim() || null,
    planPrefix: options.planPrefix?.trim() || null,
    extensions: options.extensions ?? null,
    olderThanDays:
      typeof options.olderThanDays === 'number' && Number.isFinite(options.olderThanDays)
        ? Math.max(0, Math.floor(options.olderThanDays))
        : null,
    clearExports: options.clearExports ?? true,
    includeTempPdfs: options.includeTempPdfs ?? false,
  });
}

export async function trackKneeboardExportFileCommand(filePath: string): Promise<void> {
  if (!isTauriRuntime() || !filePath.trim()) return;
  await invoke('track_kneeboard_export_file', { filePath: filePath.trim() });
}

export async function resolveDcsExecutableCommand(
  dcsWorldRootPath?: string | null
): Promise<DcsExecutableInfo> {
  if (isTauriRuntime()) {
    return await invoke<DcsExecutableInfo>('resolve_dcs_executable', {
      dcsWorldRootPath: dcsWorldRootPath?.trim() || null,
    });
  }

  const fallbackRoot =
    dcsWorldRootPath?.trim() || 'C:\\Program Files\\Eagle Dynamics\\DCS World';
  return {
    found: true,
    executablePath: `${fallbackRoot}\\bin\\DCS.exe`,
    resolvedRoot: fallbackRoot,
  };
}

export async function launchDcsAndConnectCommand(options: {
  dcsWorldRootPath?: string | null;
  dcsSavedGamesPath?: string | null;
  serverAddress: string;
  password?: string | null;
  serverName?: string | null;
}): Promise<DcsLaunchResult> {
  if (isTauriRuntime()) {
    return await invoke<DcsLaunchResult>('launch_dcs_and_connect', {
      dcsWorldRootPath: options.dcsWorldRootPath?.trim() || null,
      dcsSavedGamesPath: options.dcsSavedGamesPath?.trim() || null,
      serverAddress: options.serverAddress,
      password: options.password?.trim() ? options.password : null,
      serverName: options.serverName?.trim() ? options.serverName.trim() : null,
    });
  }

  const fallbackRoot =
    options.dcsWorldRootPath?.trim() || 'C:\\Program Files\\Eagle Dynamics\\DCS World';
  const fallbackSavedGames =
    options.dcsSavedGamesPath?.trim() || 'C:\\Users\\Pilot\\Saved Games\\DCS';
  const exePath = `${fallbackRoot}\\bin\\DCS.exe`;
  const hookPath = `${fallbackSavedGames}\\Scripts\\Hooks\\GTFO-Companion-Connect.lua`;
  const hasPw = Boolean(options.password && options.password.trim());
  console.info(
    `[Browser Preview] Would launch "${exePath}" --no-launcher and send UDP hook command to "${options.serverAddress}"${hasPw ? ' (with password)' : ''}`
  );
  return {
    executablePath: exePath,
    serverAddress: options.serverAddress,
    usedPassword: hasPw,
    pid: null,
    mode: 'launched',
    hookPath,
    launcherBypassedInOptions: false,
  };
}

export async function onDcsLaunchStatus(
  handler: (event: DcsLaunchStatusEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return await listen<DcsLaunchStatusEvent>('dcs-launch-status', (event) => {
    handler(event.payload);
  });
}

// =========================================================================
// SRS RADIO SCANNER (DESKTOP-ONLY)
// =========================================================================

export async function srsListOutputDevicesCommand(): Promise<SrsAudioDevice[]> {
  if (!isTauriRuntime()) return [];
  return await invoke<SrsAudioDevice[]>('srs_list_output_devices');
}

export async function srsStartMonitoringCommand(config: {
  servers: Array<{
    serverKey: string;
    label: string;
    address: string;
    enabled: boolean;
    coalition: 'spectator' | 'blue' | 'red';
    useEam: boolean;
    eamPassword?: string | null;
  }>;
  presets: Array<{
    id: string;
    label: string;
    freqHz: number;
    modulation: 'AM' | 'FM';
    enabled: boolean;
    volume: number;
    muted: boolean;
    solo: boolean;
  }>;
  audio: SrsAudioConfig;
}): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_start_monitoring', { config });
}

export async function srsStopMonitoringCommand(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_stop_monitoring');
}

export async function srsUpdateServersCommand(
  servers: Array<{
    serverKey: string;
    label: string;
    address: string;
    enabled: boolean;
    coalition: 'spectator' | 'blue' | 'red';
    useEam: boolean;
    eamPassword?: string | null;
  }>
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_update_servers', { servers });
}

export async function srsUpdatePresetsCommand(
  presets: Array<{
    id: string;
    label: string;
    freqHz: number;
    modulation: 'AM' | 'FM';
    enabled: boolean;
    volume: number;
    muted: boolean;
    solo: boolean;
  }>
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_update_presets', { presets });
}

export async function srsSetAudioConfigCommand(config: SrsAudioConfig): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_set_audio_config', { config });
}

export async function srsSetEamPasswordCommand(serverKey: string, password: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('srs_set_eam_password', { serverKey, password });
}

export async function srsHasEamPasswordCommand(serverKey: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  return await invoke<boolean>('srs_has_eam_password', { serverKey });
}

export async function srsGetStateCommand(): Promise<SrsRuntimeSnapshot> {
  if (!isTauriRuntime()) {
    return { isMonitoring: false, activeServerKeys: [] };
  }
  return await invoke<SrsRuntimeSnapshot>('srs_get_state');
}

export async function onSrsServerStatus(
  handler: (event: SrsServerStatusEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return await listen<SrsServerStatusEvent>('srs:server-status', (event) => {
    handler(event.payload);
  });
}

export async function onSrsRxActivity(
  handler: (event: SrsRxActivityEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return await listen<SrsRxActivityEvent>('srs:rx-activity', (event) => {
    handler(event.payload);
  });
}


