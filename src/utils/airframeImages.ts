import { normalizePortalCdnUrl } from '../data/portalData';
import { AssetItem } from '../types';

export interface AirframeImageTarget {
  name?: string | null;
  abbreviation?: string | null;
  dcsEntity?: string | null;
  imageUrl?: string | null;
}

const normalize = (str?: string | null): string => {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
};

const AIRCRAFT_FAMILIES: Record<string, string[]> = {
  fa18: ['fa18', 'fa18c', 'hornet', 'f18'],
  f16: ['f16', 'f16c', 'viper', 'fightingfalcon'],
  f14: ['f14', 'f14a', 'f14b', 'tomcat'],
  f15: ['f15', 'f15e', 'f15c', 'strikeeagle', 'eagle'],
  a10: ['a10', 'a10c', 'a10cii', 'warthog', 'thunderbolt'],
  ah64: ['ah64', 'ah64d', 'apache'],
  ch47: ['ch47', 'ch47f', 'chinook'],
  uh60: ['uh60', 'uh60l', 'blackhawk'],
};

/**
 * Find a matching livery (or asset) preview for the given airframe.
 */
export function findMatchingLivery(
  airframe: AirframeImageTarget,
  assets: AssetItem[] = []
): AssetItem | undefined {
  const normName = normalize(airframe.name);
  const normAbbr = normalize(airframe.abbreviation);
  const normEntity = normalize(airframe.dcsEntity);

  const liveries = assets.filter((a) => a.category === 'livery' && a.imagePreviewUrl);

  // 1. Direct match on aircraftOrModule
  let match = liveries.find((l) => {
    const normMod = normalize(l.aircraftOrModule);
    if (!normMod) return false;
    return (
      normMod === normName ||
      normMod === normEntity ||
      normMod === normAbbr ||
      (normName.length > 0 && normName.includes(normMod)) ||
      (normName.length > 0 && normMod.includes(normName))
    );
  });

  // 2. Target folder match (e.g. "Liveries/FA-18C_hornet/...")
  if (!match) {
    match = liveries.find((l) => {
      const normTarget = normalize(l.targetFolder);
      return (
        (normEntity && normTarget.includes(normEntity)) ||
        (normAbbr && normAbbr.length >= 3 && normTarget.includes(normAbbr))
      );
    });
  }

  // 3. Aircraft family synonyms
  if (!match) {
    for (const keywords of Object.values(AIRCRAFT_FAMILIES)) {
      const matchesAirframe = keywords.some(
        (kw) => normName.includes(kw) || normAbbr.includes(kw) || normEntity.includes(kw)
      );
      if (matchesAirframe) {
        match = liveries.find((l) => {
          const normMod = normalize(l.aircraftOrModule);
          const normTitle = normalize(l.name);
          const normTarget = normalize(l.targetFolder);
          return keywords.some(
            (kw) =>
              normMod.includes(kw) || normTitle.includes(kw) || normTarget.includes(kw)
          );
        });
        if (match) break;
      }
    }
  }

  // 4. Fallback across all assets (mods etc.)
  if (!match) {
    match = assets.find((a) => {
      if (!a.imagePreviewUrl) return false;
      const normMod = normalize(a.aircraftOrModule);
      return Boolean(
        normMod &&
          (normMod === normName ||
            normMod === normEntity ||
            (normName.length > 0 && normName.includes(normMod)) ||
            (normName.length > 0 && normMod.includes(normName)))
      );
    });
  }

  return match;
}

/**
 * Resolve an airframe's display image: attached hero image first, then matching livery preview fallback.
 */
export function resolveAirframeImageUrl(
  airframe: AirframeImageTarget,
  assets: AssetItem[] = []
): string | null {
  const heroUrl = normalizePortalCdnUrl(airframe.imageUrl, '');
  if (heroUrl) {
    return heroUrl;
  }

  const matchingLivery = findMatchingLivery(airframe, assets);
  const liveryUrl = matchingLivery?.imagePreviewUrl
    ? normalizePortalCdnUrl(matchingLivery.imagePreviewUrl, '')
    : '';

  return liveryUrl || null;
}
