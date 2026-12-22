import { useSyncExternalStore } from 'react';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';
import {
  EMPTY_MENTION_CATALOG,
  MentionCatalog,
  MentionCategory,
  MentionLookup,
  MentionLookupRoleCategory,
  MentionOption,
} from '../utils/discordMentions';

export interface MentionStoreState {
  catalog: MentionCatalog;
  loaded: boolean;
  loading: boolean;
  error: string | null;
  loadedKey: string | null;
}

const INITIAL_STATE: MentionStoreState = {
  catalog: EMPTY_MENTION_CATALOG,
  loaded: false,
  loading: false,
  error: null,
  loadedKey: null,
};

let storeState: MentionStoreState = INITIAL_STATE;
let inFlightKey: string | null = null;
let inFlightPromise: Promise<MentionCatalog> | null = null;
const listeners = new Set<() => void>();

function setStoreState(next: MentionStoreState): void {
  storeState = next;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber notification errors
    }
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): MentionStoreState {
  return storeState;
}

function normalizeMentionOption(
  raw: Record<string, unknown>,
  fallbackCategory: MentionCategory
): MentionOption | null {
  const id = String(raw.id ?? '').trim();
  if (!id) return null;

  const categoryRaw = String(raw.category ?? fallbackCategory);
  const category: MentionCategory =
    categoryRaw === 'group' ||
    categoryRaw === 'squadron' ||
    categoryRaw === 'airframe' ||
    categoryRaw === 'qualification' ||
    categoryRaw === 'user'
      ? categoryRaw
      : fallbackCategory;

  const token =
    typeof raw.token === 'string' && raw.token.trim()
      ? raw.token.trim()
      : category === 'user'
      ? `<@${id}>`
      : `<@&${id}>`;

  const label = String(raw.label ?? '').trim() || id;
  const abbreviation =
    typeof raw.abbreviation === 'string' && raw.abbreviation.trim()
      ? raw.abbreviation.trim()
      : null;
  const subtitle =
    typeof raw.subtitle === 'string' && raw.subtitle.trim() ? raw.subtitle.trim() : null;
  const imageUrl =
    typeof (raw.imageUrl ?? raw.image_url) === 'string' &&
    String(raw.imageUrl ?? raw.image_url).trim()
      ? String(raw.imageUrl ?? raw.image_url).trim()
      : null;
  const avatarUrl =
    typeof (raw.avatarUrl ?? raw.avatar_url) === 'string' &&
    String(raw.avatarUrl ?? raw.avatar_url).trim()
      ? String(raw.avatarUrl ?? raw.avatar_url).trim()
      : null;

  const keywords = Array.isArray(raw.keywords)
    ? raw.keywords.map((k) => String(k).toLowerCase()).filter(Boolean)
    : [label.toLowerCase(), abbreviation?.toLowerCase() ?? ''].filter(Boolean);

  return {
    category,
    id,
    token,
    label,
    abbreviation,
    subtitle,
    imageUrl,
    avatarUrl,
    keywords,
  };
}

function normalizeMentionList(items: unknown, category: MentionCategory): MentionOption[] {
  if (!Array.isArray(items)) return [];
  return items
    .map((entry) =>
      entry && typeof entry === 'object'
        ? normalizeMentionOption(entry as Record<string, unknown>, category)
        : null
    )
    .filter((item): item is MentionOption => item !== null);
}

function normalizeLookup(
  rawLookup: unknown,
  groups: MentionOption[],
  squadrons: MentionOption[],
  airframes: MentionOption[],
  qualifications: MentionOption[],
  users: MentionOption[]
): MentionLookup {
  const usersMap: Record<string, string> = {};
  const rolesMap: Record<string, { label: string; category: MentionLookupRoleCategory }> = {};

  if (rawLookup && typeof rawLookup === 'object') {
    const lookupObj = rawLookup as Record<string, unknown>;
    if (lookupObj.users && typeof lookupObj.users === 'object') {
      Object.entries(lookupObj.users as Record<string, unknown>).forEach(([id, name]) => {
        if (id && typeof name === 'string' && name.trim()) {
          usersMap[id] = name.trim();
        }
      });
    }
    if (lookupObj.roles && typeof lookupObj.roles === 'object') {
      Object.entries(lookupObj.roles as Record<string, unknown>).forEach(([id, entry]) => {
        if (!id) return;
        if (typeof entry === 'string' && entry.trim()) {
          rolesMap[id] = { label: entry.trim(), category: 'role' };
        } else if (entry && typeof entry === 'object') {
          const obj = entry as Record<string, unknown>;
          const label = String(obj.label ?? '').trim();
          const catRaw = String(obj.category ?? 'role');
          const category: MentionLookupRoleCategory =
            catRaw === 'group' ||
            catRaw === 'squadron' ||
            catRaw === 'airframe' ||
            catRaw === 'qualification' ||
            catRaw === 'user' ||
            catRaw === 'role'
              ? catRaw
              : 'role';
          if (label) {
            rolesMap[id] = { label, category };
          }
        }
      });
    }
  }

  users.forEach((u) => {
    if (!usersMap[u.id]) {
      usersMap[u.id] = u.label;
    }
  });

  [...groups, ...squadrons, ...airframes, ...qualifications].forEach((r) => {
    rolesMap[r.id] = { label: r.label, category: r.category };
  });

  return { users: usersMap, roles: rolesMap };
}

/**
 * Fetch the Discord mention catalog from the Laravel Companion API.
 */
export async function fetchMentionCatalog(
  baseUrl: string,
  token?: string
): Promise<MentionCatalog> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/mentions`;

  const res = await sendPortalApiRequest<Record<string, unknown>>(
    endpoint,
    'GET',
    undefined,
    token
  );

  const groups = normalizeMentionList(res?.groups, 'group');
  const squadrons = normalizeMentionList(res?.squadrons, 'squadron');
  const airframes = normalizeMentionList(res?.airframes, 'airframe');
  const qualifications = normalizeMentionList(res?.qualifications, 'qualification');
  const users = normalizeMentionList(res?.users, 'user');

  return {
    groups,
    squadrons,
    airframes,
    qualifications,
    users,
    allItems: [...groups, ...squadrons, ...airframes, ...qualifications, ...users],
    lookup: normalizeLookup(res?.lookup, groups, squadrons, airframes, qualifications, users),
  };
}

/**
 * Ensure the shared mention catalog is loaded for the current session (deduplicating concurrent fetches).
 */
export async function ensureMentionCatalogLoaded(
  baseUrl: string,
  token?: string,
  force = false
): Promise<MentionCatalog> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const requestKey = `${cleanBase}|${token ? 'auth' : 'anon'}`;

  if (!force && storeState.loaded && storeState.loadedKey === requestKey) {
    return storeState.catalog;
  }

  if (!force && inFlightPromise && inFlightKey === requestKey) {
    return inFlightPromise;
  }

  setStoreState({
    ...storeState,
    loading: true,
    error: null,
  });

  inFlightKey = requestKey;
  inFlightPromise = fetchMentionCatalog(baseUrl, token)
    .then((catalog) => {
      setStoreState({
        catalog,
        loaded: true,
        loading: false,
        error: null,
        loadedKey: requestKey,
      });
      return catalog;
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err || 'Failed to load mentions');
      setStoreState({
        ...storeState,
        loading: false,
        error: message,
      });
      return storeState.catalog;
    })
    .finally(() => {
      if (inFlightKey === requestKey) {
        inFlightKey = null;
        inFlightPromise = null;
      }
    });

  return inFlightPromise;
}

/**
 * Clear the cached mention catalog (e.g. on logout).
 */
export function invalidateMentionCatalog(): void {
  inFlightKey = null;
  inFlightPromise = null;
  setStoreState(INITIAL_STATE);
}

/**
 * Synchronous lookup accessor for non-hook helpers such as `stripMarkdown`.
 */
export function getCachedMentionLookup(): MentionLookup {
  return storeState.catalog.lookup;
}

/**
 * Subscribe React components to the shared mention catalog store.
 */
export function useMentionCatalog(): {
  catalog: MentionCatalog;
  loaded: boolean;
  loading: boolean;
  error: string | null;
} {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    catalog: snapshot.catalog,
    loaded: snapshot.loaded,
    loading: snapshot.loading,
    error: snapshot.error,
  };
}
