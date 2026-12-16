import { WalkthroughState, WalkthroughStatus } from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export const CURRENT_WALKTHROUGH_VERSION = 1;

const VALID_STATUSES: ReadonlySet<WalkthroughStatus> = new Set([
  'shown',
  'dismissed',
  'completed',
]);

export function getWalkthroughStorageKey(discordId: string): string {
  return `gtfo_walkthrough_state_v1_${discordId.trim()}`;
}

export function hasSeenCurrentWalkthrough(state: WalkthroughState | null | undefined): boolean {
  return Boolean(state && state.seen && state.version >= CURRENT_WALKTHROUGH_VERSION);
}

function normalizeStatus(raw: unknown): WalkthroughStatus {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (VALID_STATUSES.has(val as WalkthroughStatus)) {
    return val as WalkthroughStatus;
  }
  return 'shown';
}

function normalizeWalkthroughCandidate(raw: unknown): WalkthroughState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const seenRaw = obj.seen ?? obj.walkthrough_seen;
  const seen = Boolean(seenRaw);
  if (!seen) return null;

  const rawVersion = Number(obj.version ?? obj.walkthrough_version ?? 1);
  const version = Number.isFinite(rawVersion) && rawVersion > 0 ? Math.floor(rawVersion) : 1;
  const status = normalizeStatus(obj.status ?? obj.walkthrough_status);
  const rawSeenAt = obj.seenAt ?? obj.seen_at ?? obj.walkthrough_seen_at;
  const seenAt =
    typeof rawSeenAt === 'string' && !Number.isNaN(new Date(rawSeenAt).getTime())
      ? rawSeenAt
      : null;

  return {
    seen: true,
    version,
    status,
    seenAt,
  };
}

export function loadCachedWalkthroughState(discordId?: string | null): WalkthroughState | null {
  const cleanId = discordId?.trim();
  if (!cleanId) return null;

  try {
    const raw = localStorage.getItem(getWalkthroughStorageKey(cleanId));
    if (!raw) return null;
    return normalizeWalkthroughCandidate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveCachedWalkthroughState(
  discordId: string | null | undefined,
  state: WalkthroughState
): void {
  const cleanId = discordId?.trim();
  if (!cleanId) return;

  try {
    localStorage.setItem(getWalkthroughStorageKey(cleanId), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function extractWalkthroughStateFromPreferences(raw: unknown): WalkthroughState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const nested = obj.walkthrough;
  if (nested && typeof nested === 'object') {
    const normalizedNested = normalizeWalkthroughCandidate(nested);
    if (normalizedNested) {
      return normalizedNested;
    }
  }

  return normalizeWalkthroughCandidate(obj);
}

export async function fetchRemoteWalkthroughState(
  baseUrl: string,
  discordId: string,
  token?: string
): Promise<WalkthroughState | null> {
  const cleanId = discordId?.trim();
  if (!cleanId) return null;

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/member/${encodeURIComponent(cleanId)}/preferences`;

  try {
    const res = await sendPortalApiRequest<Record<string, unknown>>(
      endpoint,
      'GET',
      undefined,
      token
    );
    if (!res || typeof res !== 'object') return null;

    const dataObj =
      res.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : null;
    const candidate = res.preferences ?? dataObj?.preferences ?? res;
    return extractWalkthroughStateFromPreferences(candidate);
  } catch {
    return null;
  }
}

export async function saveRemoteWalkthroughState(
  baseUrl: string,
  discordId: string,
  state: WalkthroughState,
  token?: string
): Promise<boolean> {
  const cleanId = discordId?.trim();
  if (!cleanId) return false;

  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/member/${encodeURIComponent(cleanId)}/preferences`;

  try {
    await sendPortalApiRequest<Record<string, unknown>>(
      endpoint,
      'PUT',
      {
        discord_id: cleanId,
        preferences: {
          walkthrough: state,
          walkthrough_seen: state.seen,
          walkthrough_version: state.version,
          walkthrough_status: state.status,
          walkthrough_seen_at: state.seenAt,
        },
      },
      token
    );
    return true;
  } catch {
    return false;
  }
}
