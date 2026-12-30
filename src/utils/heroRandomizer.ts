const RECENT_IDS_STORAGE_KEY = 'gtfo_hero_recent_ids';
const LAST_ID_STORAGE_KEY = 'gtfo_hero_last_id';
const MAX_RECENT_IDS = 60;

function normalizePositiveIntId(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    return null;
  }
  return value;
}

export function getRecentHeroImageIds(): number[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_IDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const seen = new Set<number>();
    const result: number[] = [];
    for (const entry of parsed) {
      const id = normalizePositiveIntId(entry);
      if (id !== null && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
    return result.slice(-MAX_RECENT_IDS);
  } catch {
    return [];
  }
}

export function getLastHeroImageId(): number | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(LAST_ID_STORAGE_KEY);
    if (!raw) return null;
    return normalizePositiveIntId(Number(raw));
  } catch {
    return null;
  }
}

export function recordViewedHeroImage(id: number): number[] {
  const validId = normalizePositiveIntId(id);
  if (validId === null) {
    return getRecentHeroImageIds();
  }

  const next = getRecentHeroImageIds().filter((entry) => entry !== validId);
  next.push(validId);
  const trimmed = next.slice(-MAX_RECENT_IDS);

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LAST_ID_STORAGE_KEY, String(validId));
      window.localStorage.setItem(RECENT_IDS_STORAGE_KEY, JSON.stringify(trimmed));
    }
  } catch {
    // ignore storage quota/privacy errors
  }

  return trimmed;
}

export function resetRecentHeroImageIds(keepId?: number | null): number[] {
  const validKeepId = normalizePositiveIntId(keepId ?? null);
  const next = validKeepId !== null ? [validKeepId] : [];

  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_IDS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota/privacy errors
  }

  return next;
}

export function shuffleArray<T>(items: readonly T[]): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function shuffleHeroImagesAvoidingFirst<T extends { id: number }>(
  items: readonly T[],
  avoidFirstId?: number | null
): T[] {
  const result = shuffleArray(items);
  if (result.length > 1 && avoidFirstId != null && result[0].id === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (result.length - 1));
    [result[0], result[swapIdx]] = [result[swapIdx], result[0]];
  }
  return result;
}

export function arrangeRandomizedHeroImages<T extends { id: number }>(
  items: readonly T[],
  recentIds: readonly number[],
  avoidFirstId?: number | null
): T[] {
  if (items.length <= 1) {
    return items.slice();
  }

  const recentSet = new Set<number>(recentIds);
  const unseen: T[] = [];
  const seen: T[] = [];

  for (const item of items) {
    if (recentSet.has(item.id)) {
      seen.push(item);
    } else {
      unseen.push(item);
    }
  }

  const shuffledUnseen = shuffleArray(unseen);
  const shuffledSeen = shuffleArray(seen);
  const result = [...shuffledUnseen, ...shuffledSeen];

  if (result.length > 1 && avoidFirstId != null && result[0].id === avoidFirstId) {
    const swapRange = shuffledUnseen.length > 1 ? shuffledUnseen.length - 1 : result.length - 1;
    const swapIdx = 1 + Math.floor(Math.random() * swapRange);
    [result[0], result[swapIdx]] = [result[swapIdx], result[0]];
  }

  return result;
}
