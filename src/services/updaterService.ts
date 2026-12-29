import { invoke } from '@tauri-apps/api/core';
import { Update } from '@tauri-apps/plugin-updater';
import type { ReleaseChannel } from '../types';
import { exit, relaunch } from '@tauri-apps/plugin-process';
import { getVersion } from '@tauri-apps/api/app';
import { isTauriRuntime, sendPortalApiRequest } from './tauriBridge';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { STATIC_CONFIG } from '../config/constants';

export interface AppUpdateInfo {
  available: boolean;
  required?: boolean;
  channel?: ReleaseChannel;
  switchedFromChannel?: ReleaseChannel | null;
  skippedIneligibleVersion?: string | null;
  minRequiredVersion?: string | null;
  requiredReason?: string | null;
  manualDownloadUrl?: string | null;
  version?: string;
  currentVersion?: string;
  body?: string;
  date?: string;
  rawUpdate?: Update | null;
}

interface ManifestUpdatePolicy {
  minRequiredVersion: string | null;
  requiredFlag: boolean;
  requiredReason: string | null;
  installerUrl: string | null;
}

export function extractManifestPolicy(update: Update | null): ManifestUpdatePolicy {
  const rawJson = (update?.rawJson || {}) as Record<string, any>;
  const manifestMinRaw =
    typeof rawJson.min_required_version === 'string'
      ? rawJson.min_required_version.trim().replace(/^v/i, '')
      : '';
  const manifestMinRequired = manifestMinRaw || null;
  const manifestRequiredFlag = rawJson.required === true;
  const manifestReason =
    typeof rawJson.required_reason === 'string' && rawJson.required_reason.trim()
      ? rawJson.required_reason.trim()
      : null;
  const manifestInstallerUrl =
    typeof rawJson.platforms?.['windows-x86_64']?.url === 'string' &&
    rawJson.platforms['windows-x86_64'].url.trim()
      ? rawJson.platforms['windows-x86_64'].url.trim()
      : null;

  return {
    minRequiredVersion: manifestMinRequired,
    requiredFlag: manifestRequiredFlag,
    requiredReason: manifestReason,
    installerUrl: manifestInstallerUrl,
  };
}

export function resolveEffectivePolicy(
  manifestPolicy: ManifestUpdatePolicy,
  portalPolicy: PortalVersionPolicy | null
): { effectiveMinRequiredVersion: string | null; effectiveReason: string | null } {
  const portalMinRequired = portalPolicy?.min_required_version || null;
  const portalReason = portalPolicy?.required_reason || null;

  let effectiveMinRequiredVersion: string | null = manifestPolicy.minRequiredVersion;
  let portalIsStricterOrEqual = false;
  if (portalMinRequired) {
    if (!effectiveMinRequiredVersion) {
      effectiveMinRequiredVersion = portalMinRequired;
      portalIsStricterOrEqual = true;
    } else {
      const cmp = compareSemver(portalMinRequired, effectiveMinRequiredVersion);
      if (cmp >= 0) {
        effectiveMinRequiredVersion = portalMinRequired;
        portalIsStricterOrEqual = true;
      }
    }
  }

  const effectiveReason = portalIsStricterOrEqual
    ? portalReason || manifestPolicy.requiredReason
    : manifestPolicy.requiredReason || portalReason;

  return { effectiveMinRequiredVersion, effectiveReason };
}

export interface PortalVersionPolicy {
  min_required_version: string | null;
  required_reason: string | null;
  release_url: string | null;
}

const DEFAULT_RELEASE_URL = 'https://github.com/pschilly/gtfo-companion-app/releases/latest';

/**
 * Compares two SemVer 2.0.0 strings (stripping leading "v" and build metadata).
 * Handles prerelease precedence: e.g. 0.6.0-beta.1 < 0.6.0-beta.2 < 0.6.0.
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const splitVersion = (raw: string): { core: number[]; prerelease: string[] } => {
    const cleaned = String(raw || '').trim().replace(/^v/i, '').split('+')[0] || '0.0.0';
    const hyphenIdx = cleaned.indexOf('-');
    const corePart = hyphenIdx >= 0 ? cleaned.slice(0, hyphenIdx) : cleaned;
    const prePart = hyphenIdx >= 0 ? cleaned.slice(hyphenIdx + 1) : '';
    const core = corePart.split('.').map((part) => {
      const n = parseInt(part, 10);
      return Number.isNaN(n) ? 0 : n;
    });
    const prerelease = prePart ? prePart.split('.').filter(Boolean) : [];
    return { core, prerelease };
  };

  const va = splitVersion(a);
  const vb = splitVersion(b);
  const len = Math.max(va.core.length, vb.core.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = va.core[i] ?? 0;
    const db = vb.core[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }

  if (va.prerelease.length === 0 && vb.prerelease.length === 0) return 0;
  if (va.prerelease.length === 0) return 1;
  if (vb.prerelease.length === 0) return -1;

  const preLen = Math.max(va.prerelease.length, vb.prerelease.length);
  for (let i = 0; i < preLen; i += 1) {
    const idA = va.prerelease[i];
    const idB = vb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;
    if (idA === idB) continue;
    const numA = /^\d+$/.test(idA);
    const numB = /^\d+$/.test(idB);
    if (numA && numB) {
      return Number(idA) > Number(idB) ? 1 : -1;
    }
    if (numA) return -1;
    if (numB) return 1;
    return idA > idB ? 1 : -1;
  }
  return 0;
}

export type UpdateDownloadProgressCallback = (
  percent: number,
  downloadedBytes: number,
  totalBytes: number
) => void;

/**
 * Retrieves the current runtime app version (from Tauri runtime or package.json fallback).
 */
export async function getRuntimeAppVersion(): Promise<string> {
  if (isTauriRuntime()) {
    try {
      const ver = await getVersion();
      if (ver) return ver;
    } catch {
      // Fallback to STATIC_CONFIG
    }
  }
  return STATIC_CONFIG.appVersion;
}

/**
 * Fetches optional live version enforcement policy from the Member Portal.
 * Fails silently with null so offline or legacy portals never block startup.
 */
export async function fetchPortalVersionPolicy(
  portalBaseUrl?: string
): Promise<PortalVersionPolicy | null> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl || STATIC_CONFIG.portalBaseUrl);
  if (!base) return null;

  try {
    const res = await sendPortalApiRequest<Record<string, unknown>>(
      `${base}/version-policy`,
      'GET'
    );
    if (!res || typeof res !== 'object') return null;

    const minRaw =
      typeof res.min_required_version === 'string'
        ? res.min_required_version.trim().replace(/^v/i, '')
        : '';
    const reasonRaw =
      typeof res.required_reason === 'string' ? res.required_reason.trim() : '';
    const releaseRaw =
      typeof res.release_url === 'string' ? res.release_url.trim() : '';

    return {
      min_required_version: minRaw || null,
      required_reason: reasonRaw || null,
      release_url: releaseRaw || null,
    };
  } catch {
    return null;
  }
}

interface ChannelUpdateMetadata {
  rid: number;
  currentVersion: string;
  version: string;
  dateUnix?: number | null;
  body?: string | null;
  rawJson: Record<string, unknown>;
}

/**
 * Checks the updater manifest for the given release channel. Beta builds are semver
 * pre-releases, so cross-channel switches (beta -> live or live -> beta) allow
 * installing the target channel's build even when its semver sorts lower.
 */
async function checkChannelUpdate(
  channel: ReleaseChannel,
  currentVersion: string,
  allowDowngradeOverride?: boolean
): Promise<Update | null> {
  const isBetaBuild = /-/.test(currentVersion);
  const allowDowngrade =
    allowDowngradeOverride ??
    ((channel === 'live' && isBetaBuild) || (channel === 'beta' && !isBetaBuild));
  const meta = await invoke<ChannelUpdateMetadata | null>('check_app_update_for_channel', {
    channel,
    allowDowngrade,
  });
  if (!meta) return null;
  return new Update({
    rid: meta.rid,
    currentVersion: meta.currentVersion,
    version: meta.version,
    date: meta.dateUnix ? new Date(meta.dateUnix * 1000).toISOString() : undefined,
    body: meta.body ?? undefined,
    rawJson: meta.rawJson,
  });
}

/**
 * Checks the channel's updater endpoint and Portal version policy for an available / required update.
 */
export async function checkForAppUpdate(
  portalBaseUrl?: string,
  channel: ReleaseChannel = 'live'
): Promise<AppUpdateInfo> {
  let runtimeVersion: string = STATIC_CONFIG.appVersion;
  if (isTauriRuntime()) {
    try {
      runtimeVersion = await getVersion();
    } catch {
      // Fallback to STATIC_CONFIG
    }
  }

  if (!isTauriRuntime()) {
    return {
      available: false,
      required: false,
      channel,
      switchedFromChannel: null,
      currentVersion: runtimeVersion,
    };
  }

  const [primaryUpdate, portalPolicy] = await Promise.all([
    checkChannelUpdate(channel, runtimeVersion).catch((err) => {
      console.warn('Tauri update check notice:', err);
      return null;
    }),
    fetchPortalVersionPolicy(portalBaseUrl),
  ]);

  const currentVersion = primaryUpdate?.currentVersion || runtimeVersion;
  const primaryManifest = extractManifestPolicy(primaryUpdate);
  const { effectiveMinRequiredVersion, effectiveReason } = resolveEffectivePolicy(
    primaryManifest,
    portalPolicy
  );

  const isBelowMinRequired = Boolean(
    effectiveMinRequiredVersion && compareSemver(currentVersion, effectiveMinRequiredVersion) < 0
  );
  const primarySatisfiesMin = Boolean(
    primaryUpdate &&
      (!effectiveMinRequiredVersion ||
        compareSemver(primaryUpdate.version, effectiveMinRequiredVersion) >= 0)
  );

  if (channel === 'beta' && isBelowMinRequired && !primarySatisfiesMin) {
    if (primaryUpdate) {
      void primaryUpdate.close().catch(() => {});
    }

    const liveFallback = await checkChannelUpdate('live', runtimeVersion, true).catch((err) => {
      console.warn('Tauri live fallback update check notice:', err);
      return null;
    });

    if (liveFallback) {
      const liveManifest = extractManifestPolicy(liveFallback);
      const livePolicy = resolveEffectivePolicy(liveManifest, portalPolicy);

      let liveMinRequired: string | null = effectiveMinRequiredVersion;
      if (livePolicy.effectiveMinRequiredVersion) {
        if (
          !liveMinRequired ||
          compareSemver(livePolicy.effectiveMinRequiredVersion, liveMinRequired) > 0
        ) {
          liveMinRequired = livePolicy.effectiveMinRequiredVersion;
        }
      }
      const liveReason = livePolicy.effectiveReason || effectiveReason;

      if (!liveMinRequired || compareSemver(liveFallback.version, liveMinRequired) >= 0) {
        return {
          available: true,
          required: true,
          channel: 'live',
          switchedFromChannel: 'beta',
          minRequiredVersion: liveMinRequired,
          requiredReason: liveReason,
          manualDownloadUrl:
            liveManifest.installerUrl || portalPolicy?.release_url || DEFAULT_RELEASE_URL,
          version: liveFallback.version,
          currentVersion: liveFallback.currentVersion || currentVersion,
          body: liveFallback.body || undefined,
          date: liveFallback.date || undefined,
          rawUpdate: liveFallback,
        };
      }

      void liveFallback.close().catch(() => {});
    }

    return {
      available: true,
      required: true,
      channel: 'beta',
      switchedFromChannel: null,
      minRequiredVersion: effectiveMinRequiredVersion,
      requiredReason: effectiveReason,
      manualDownloadUrl: portalPolicy?.release_url || DEFAULT_RELEASE_URL,
      version: effectiveMinRequiredVersion || undefined,
      currentVersion,
      rawUpdate: null,
    };
  }

  if (
    channel === 'beta' &&
    primaryUpdate &&
    effectiveMinRequiredVersion &&
    compareSemver(primaryUpdate.version, effectiveMinRequiredVersion) < 0
  ) {
    const skippedVersion = primaryUpdate.version;
    void primaryUpdate.close().catch(() => {});
    return {
      available: false,
      required: false,
      channel: 'beta',
      switchedFromChannel: null,
      skippedIneligibleVersion: skippedVersion,
      minRequiredVersion: effectiveMinRequiredVersion,
      manualDownloadUrl: portalPolicy?.release_url || DEFAULT_RELEASE_URL,
      currentVersion,
    };
  }

  const isUpdateMarkedRequired = Boolean(
    primaryUpdate &&
      primaryManifest.requiredFlag &&
      compareSemver(currentVersion, primaryUpdate.version) < 0
  );
  const isRequired = isBelowMinRequired || isUpdateMarkedRequired;
  const manualDownloadUrl =
    primaryManifest.installerUrl || portalPolicy?.release_url || DEFAULT_RELEASE_URL;

  if (primaryUpdate) {
    return {
      available: true,
      required: isRequired,
      channel,
      switchedFromChannel: null,
      minRequiredVersion: effectiveMinRequiredVersion,
      requiredReason: effectiveReason,
      manualDownloadUrl,
      version: primaryUpdate.version,
      currentVersion,
      body: primaryUpdate.body || undefined,
      date: primaryUpdate.date || undefined,
      rawUpdate: primaryUpdate,
    };
  }

  if (isRequired) {
    return {
      available: true,
      required: true,
      channel,
      switchedFromChannel: null,
      minRequiredVersion: effectiveMinRequiredVersion,
      requiredReason: effectiveReason,
      manualDownloadUrl,
      version: effectiveMinRequiredVersion || undefined,
      currentVersion,
      rawUpdate: null,
    };
  }

  return {
    available: false,
    required: false,
    channel,
    switchedFromChannel: null,
    minRequiredVersion: effectiveMinRequiredVersion,
    manualDownloadUrl,
    currentVersion,
  };
}

/**
 * Downloads and applies the update with progress tracking.
 */
export async function downloadAndInstallUpdate(
  update: Update,
  onProgress?: UpdateDownloadProgressCallback
): Promise<void> {
  let downloaded = 0;
  let totalLength = 0;

  await update.downloadAndInstall((event) => {
    switch (event.event) {
      case 'Started':
        totalLength = event.data.contentLength || 0;
        if (onProgress) onProgress(0, 0, totalLength);
        break;
      case 'Progress':
        downloaded += event.data.chunkLength;
        const percent = totalLength > 0 ? Math.min(100, Math.round((downloaded / totalLength) * 100)) : 0;
        if (onProgress) onProgress(percent, downloaded, totalLength);
        break;
      case 'Finished':
        if (onProgress) onProgress(100, totalLength, totalLength);
        break;
    }
  });
}

/**
 * Relaunches the updated application.
 */
export async function relaunchApp(): Promise<void> {
  if (isTauriRuntime()) {
    await relaunch();
  } else {
    window.location.reload();
  }
}

/**
 * Exits the application cleanly.
 */
export async function quitApp(): Promise<void> {
  if (isTauriRuntime()) {
    await exit(0);
  } else {
    window.close();
  }
}
