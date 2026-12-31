import { STATIC_CONFIG } from '../config/constants';
import { CampaignSubTab, StatisticsSubTab } from '../types';
import { MissionModalSection } from '../views/campaigns/CampaignMissionModal';

export type CampaignDeepLinkSubTab = Exclude<CampaignSubTab, 'campaigns_grid'>;

export type ShareLinkTarget =
  | { type: 'home' }
  | { type: 'news'; announcementId?: number | null }
  | { type: 'servers' }
  | { type: 'calendar'; eventUid?: string | null }
  | { type: 'qualifications'; target?: string | number | null }
  | {
      type: 'campaigns';
      campaignId?: number | null;
      subTab?: CampaignSubTab;
      missionId?: number | null;
      missionSection?: MissionModalSection | null;
      flightPlanId?: number | string | null;
      lat?: number | null;
      lng?: number | null;
    }
  | { type: 'training_missions'; sortieId?: number | null }
  | {
      type: 'training_maps';
      trainingMapId?: number | null;
      flightPlanId?: number | string | null;
      lat?: number | null;
      lng?: number | null;
    }
  | { type: 'atc'; flightPlanId?: number | string | null }
  | { type: 'efb'; flightPlanId?: number | string | null }
  | { type: 'roster'; memberId?: number | null }
  | { type: 'elections'; electionId?: number | null }
  | { type: 'statistics'; subTab?: StatisticsSubTab; passId?: number | null }
  | { type: 'instructor_zone' }
  | { type: 'year_in_review'; year?: number | null };

const CAMPAIGN_SUB_TABS: ReadonlySet<CampaignDeepLinkSubTab> = new Set([
  'overview',
  'map',
  'lore',
  'missions',
  'intel',
  'airframes',
]);

const MISSION_SECTIONS: ReadonlySet<MissionModalSection> = new Set([
  'overview',
  'objectives',
  'sorties',
  'aar',
  'comms_packages',
]);

const DEFAULT_PORTAL_ORIGIN = 'https://members.globaltaskforceoverlord.org';

export function getPortalOrigin(portalApiUrl?: string): string {
  const raw = (portalApiUrl || STATIC_CONFIG.portalBaseUrl || DEFAULT_PORTAL_ORIGIN).trim();
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_PORTAL_ORIGIN;
  }
}

export function buildDeepLinkPath(target: ShareLinkTarget): string {
  switch (target.type) {
    case 'home':
      return 'home';

    case 'news':
      return target.announcementId && Number(target.announcementId) > 0
        ? `news/${Number(target.announcementId)}`
        : 'news';

    case 'servers':
      return 'servers';

    case 'calendar':
      return target.eventUid ? `calendar/${encodeURIComponent(target.eventUid)}` : 'calendar';

    case 'qualifications':
      return target.target !== null && target.target !== undefined && String(target.target).trim() !== ''
        ? `qualifications/${encodeURIComponent(String(target.target).trim())}`
        : 'qualifications';

    case 'campaigns': {
      const campaignId = target.campaignId && Number(target.campaignId) > 0 ? Number(target.campaignId) : null;
      if (!campaignId || target.subTab === 'campaigns_grid') {
        return 'campaigns';
      }

      if (
        target.flightPlanId !== null &&
        target.flightPlanId !== undefined &&
        String(target.flightPlanId).trim() !== ''
      ) {
        return `campaigns/${campaignId}/map/flight-plan/${encodeURIComponent(
          String(target.flightPlanId).trim()
        )}`;
      }

      if (target.missionId && Number(target.missionId) > 0 && target.subTab !== 'map') {
        const params = new URLSearchParams();
        if (target.missionSection && MISSION_SECTIONS.has(target.missionSection)) {
          params.set('section', target.missionSection);
        }
        const qs = params.toString();
        return `campaigns/${campaignId}/missions/${Number(target.missionId)}${qs ? `?${qs}` : ''}`;
      }

      const section: CampaignDeepLinkSubTab =
        target.subTab && CAMPAIGN_SUB_TABS.has(target.subTab as CampaignDeepLinkSubTab)
          ? (target.subTab as CampaignDeepLinkSubTab)
          : 'overview';

      if (section === 'map') {
        const params = new URLSearchParams();
        if (
          typeof target.lat === 'number' &&
          typeof target.lng === 'number' &&
          Number.isFinite(target.lat) &&
          Number.isFinite(target.lng)
        ) {
          params.set('lat', target.lat.toFixed(6));
          params.set('lng', target.lng.toFixed(6));
        }
        if (target.missionId && Number(target.missionId) > 0) {
          params.set('mission', String(Number(target.missionId)));
        }
        const qs = params.toString();
        return `campaigns/${campaignId}/map${qs ? `?${qs}` : ''}`;
      }

      return `campaigns/${campaignId}/${section}`;
    }

    case 'training_missions':
      return target.sortieId && Number(target.sortieId) > 0
        ? `training/missions/${Number(target.sortieId)}`
        : 'training/missions';

    case 'training_maps': {
      const mapId =
        target.trainingMapId && Number(target.trainingMapId) > 0
          ? Number(target.trainingMapId)
          : null;
      if (!mapId) {
        return 'training/maps';
      }

      if (
        target.flightPlanId !== null &&
        target.flightPlanId !== undefined &&
        String(target.flightPlanId).trim() !== ''
      ) {
        return `training/maps/${mapId}/flight-plan/${encodeURIComponent(
          String(target.flightPlanId).trim()
        )}`;
      }

      const params = new URLSearchParams();
      if (
        typeof target.lat === 'number' &&
        typeof target.lng === 'number' &&
        Number.isFinite(target.lat) &&
        Number.isFinite(target.lng)
      ) {
        params.set('lat', target.lat.toFixed(6));
        params.set('lng', target.lng.toFixed(6));
      }
      const qs = params.toString();
      return `training/maps/${mapId}${qs ? `?${qs}` : ''}`;
    }

    case 'atc':
      return target.flightPlanId !== null &&
        target.flightPlanId !== undefined &&
        String(target.flightPlanId).trim() !== ''
        ? `atc/${encodeURIComponent(String(target.flightPlanId).trim())}`
        : 'atc';

    case 'efb':
      return target.flightPlanId !== null &&
        target.flightPlanId !== undefined &&
        String(target.flightPlanId).trim() !== ''
        ? `efb/${encodeURIComponent(String(target.flightPlanId).trim())}`
        : 'efb';

    case 'roster':
      return target.memberId && Number(target.memberId) > 0
        ? `roster/${Number(target.memberId)}`
        : 'roster';

    case 'elections':
      return target.electionId && Number(target.electionId) > 0
        ? `elections/${Number(target.electionId)}`
        : 'elections';

    case 'statistics': {
      if (target.subTab === 'lso_board' || target.subTab === 'rso_board') {
        const boardSlug = target.subTab === 'lso_board' ? 'lso' : 'rso';
        return target.passId && Number(target.passId) > 0
          ? `training/statistics/${boardSlug}/${Number(target.passId)}`
          : `training/statistics/${boardSlug}`;
      }
      return 'training/statistics';
    }

    case 'instructor_zone':
      return 'training/instructor-desk';

    case 'year_in_review':
      return target.year && Number(target.year) > 0
        ? `year-in-review/${Number(target.year)}`
        : 'year-in-review';
  }
}

export function buildProtocolUrl(target: ShareLinkTarget): string {
  return `gtfo://${buildDeepLinkPath(target)}`;
}

export function buildShareUrl(target: ShareLinkTarget, portalApiUrl?: string): string {
  const shareBase = STATIC_CONFIG.shareBaseUrl.trim();
  const origin = shareBase ? getPortalOrigin(shareBase) : getPortalOrigin(portalApiUrl);
  return `${origin}/open/${buildDeepLinkPath(target)}`;
}

export async function copyShareLinkToClipboard(
  target: ShareLinkTarget,
  portalApiUrl?: string
): Promise<string> {
  const shareUrl = buildShareUrl(target, portalApiUrl);
  await navigator.clipboard.writeText(shareUrl);
  return shareUrl;
}

export function parseDeepLinkUrl(rawUrl: string): ShareLinkTarget | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  let segments: string[] = [];
  if (parsed.protocol.toLowerCase() === 'gtfo:') {
    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    if (parsed.hostname) {
      segments = [parsed.hostname, ...pathSegments];
    } else {
      segments = pathSegments;
    }
  } else if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
    const pathSegments = parsed.pathname.split('/').filter(Boolean);
    if (pathSegments.length === 0) {
      return null;
    }
    if (pathSegments[0]?.toLowerCase() === 'open') {
      segments = pathSegments.slice(1);
    } else {
      segments = pathSegments;
    }
  } else {
    return null;
  }

  let decoded: string[];
  try {
    decoded = segments.map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  const root = (decoded[0] || 'home').toLowerCase();

  if (root === 'home') {
    return { type: 'home' };
  }

  if (root === 'news') {
    const rawId = decoded[1];
    const announcementId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;
    return announcementId ? { type: 'news', announcementId } : { type: 'news' };
  }

  if (root === 'servers') {
    return { type: 'servers' };
  }

  if (root === 'calendar') {
    const uid = decoded[1];
    if (uid && /^(campaign|training|event)-\d+$/i.test(uid)) {
      return { type: 'calendar', eventUid: uid.toLowerCase() };
    }
    return { type: 'calendar' };
  }

  if (root === 'qualifications') {
    const target = decoded[1];
    if (target && /^[A-Za-z0-9_-]{1,64}$/.test(target)) {
      return { type: 'qualifications', target };
    }
    return { type: 'qualifications' };
  }

  if (root === 'campaigns') {
    if (!decoded[1]) {
      return { type: 'campaigns' };
    }
    const campaignId = Number(decoded[1]);
    if (!Number.isInteger(campaignId) || campaignId <= 0) {
      return { type: 'campaigns' };
    }

    const second = decoded[2]?.toLowerCase();
    if (!second) {
      return { type: 'campaigns', campaignId, subTab: 'overview' };
    }

    if (second === 'map' && decoded[3]?.toLowerCase() === 'flight-plan' && decoded[4]) {
      const rawPlanId = decoded[4];
      const numericId = /^\d+$/.test(rawPlanId) ? Number(rawPlanId) : rawPlanId;
      return {
        type: 'campaigns',
        campaignId,
        subTab: 'map',
        flightPlanId: numericId,
      };
    }

    if (second === 'missions' && decoded[3] && /^\d+$/.test(decoded[3])) {
      const missionId = Number(decoded[3]);
      const rawSection = parsed.searchParams.get('section')?.toLowerCase() as MissionModalSection | undefined;
      const missionSection =
        rawSection && MISSION_SECTIONS.has(rawSection) ? rawSection : undefined;
      return {
        type: 'campaigns',
        campaignId,
        subTab: 'missions',
        missionId,
        missionSection,
      };
    }

    if (CAMPAIGN_SUB_TABS.has(second as CampaignDeepLinkSubTab)) {
      const subTab = second as CampaignDeepLinkSubTab;
      if (subTab === 'map') {
        const latStr = parsed.searchParams.get('lat');
        const lngStr = parsed.searchParams.get('lng');
        const lat = latStr !== null ? Number(latStr) : null;
        const lng = lngStr !== null ? Number(lngStr) : null;
        const hasValidCoords =
          lat !== null &&
          lng !== null &&
          Number.isFinite(lat) &&
          Number.isFinite(lng) &&
          lat >= -90 &&
          lat <= 90 &&
          lng >= -180 &&
          lng <= 180;

        const missionStr = parsed.searchParams.get('mission');
        const missionId =
          missionStr && /^\d+$/.test(missionStr) && Number(missionStr) > 0
            ? Number(missionStr)
            : null;

        return {
          type: 'campaigns',
          campaignId,
          subTab: 'map',
          ...(hasValidCoords ? { lat, lng } : {}),
          ...(missionId ? { missionId } : {}),
        };
      }

      return { type: 'campaigns', campaignId, subTab };
    }

    return { type: 'campaigns', campaignId, subTab: 'overview' };
  }

  if (root === 'training') {
    const second = decoded[1]?.toLowerCase();
    if (!second || second === 'missions') {
      const sortieStr = decoded[2];
      const sortieId =
        sortieStr && /^\d+$/.test(sortieStr) && Number(sortieStr) > 0
          ? Number(sortieStr)
          : null;
      return {
        type: 'training_missions',
        ...(sortieId ? { sortieId } : {}),
      };
    }

    if (second === 'maps') {
      if (!decoded[2]) {
        return { type: 'training_maps' };
      }
      const trainingMapId = Number(decoded[2]);
      if (!Number.isInteger(trainingMapId) || trainingMapId <= 0) {
        return { type: 'training_maps' };
      }

      if (decoded[3]?.toLowerCase() === 'flight-plan' && decoded[4]) {
        const rawPlanId = decoded[4];
        const numericId = /^\d+$/.test(rawPlanId) ? Number(rawPlanId) : rawPlanId;
        return {
          type: 'training_maps',
          trainingMapId,
          flightPlanId: numericId,
        };
      }

      const latStr = parsed.searchParams.get('lat');
      const lngStr = parsed.searchParams.get('lng');
      const lat = latStr !== null ? Number(latStr) : null;
      const lng = lngStr !== null ? Number(lngStr) : null;
      const hasValidCoords =
        lat !== null &&
        lng !== null &&
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180;

      return {
        type: 'training_maps',
        trainingMapId,
        ...(hasValidCoords ? { lat, lng } : {}),
      };
    }

    if (second === 'statistics') {
      const third = decoded[2]?.toLowerCase();
      if (third === 'lso' || third === 'rso') {
        const subTab: StatisticsSubTab = third === 'lso' ? 'lso_board' : 'rso_board';
        const rawPassId = decoded[3];
        const passId =
          rawPassId && /^\d+$/.test(rawPassId) && Number(rawPassId) > 0 ? Number(rawPassId) : null;
        return {
          type: 'statistics',
          subTab,
          ...(passId ? { passId } : {}),
        };
      }
      return { type: 'statistics', subTab: 'overview' };
    }

    if (second === 'instructor-desk' || second === 'instructor-zone') {
      return { type: 'instructor_zone' };
    }
  }

  if (root === 'instructor-desk' || root === 'instructor-zone') {
    return { type: 'instructor_zone' };
  }

  // Retroactive support for legacy Filament RSO/LSO board links
  // e.g. /admin/statistics/lso-board?pass=269 or /member/statistics/rso-board?pass=881
  if (
    (root === 'admin' || root === 'member') &&
    decoded[1]?.toLowerCase() === 'statistics' &&
    (decoded[2]?.toLowerCase() === 'lso-board' || decoded[2]?.toLowerCase() === 'rso-board')
  ) {
    const subTab: StatisticsSubTab =
      decoded[2].toLowerCase() === 'lso-board' ? 'lso_board' : 'rso_board';
    const rawPassId = parsed.searchParams.get('pass');
    const passId =
      rawPassId && /^\d+$/.test(rawPassId) && Number(rawPassId) > 0 ? Number(rawPassId) : null;
    return {
      type: 'statistics',
      subTab,
      ...(passId ? { passId } : {}),
    };
  }

  if (root === 'atc') {
    const rawPlanId = decoded[1];
    if (rawPlanId && /^[A-Za-z0-9_-]{1,32}$/.test(rawPlanId)) {
      const flightPlanId = /^\d+$/.test(rawPlanId) ? Number(rawPlanId) : rawPlanId;
      return { type: 'atc', flightPlanId };
    }
    return { type: 'atc' };
  }

  if (root === 'efb') {
    const rawPlanId = decoded[1];
    if (rawPlanId && /^[A-Za-z0-9_-]{1,32}$/.test(rawPlanId)) {
      const flightPlanId = /^\d+$/.test(rawPlanId) ? Number(rawPlanId) : rawPlanId;
      return { type: 'efb', flightPlanId };
    }
    return { type: 'efb' };
  }

  if (root === 'roster') {
    const rawMemberId = decoded[1];
    const memberId =
      rawMemberId && /^\d+$/.test(rawMemberId) && Number(rawMemberId) > 0
        ? Number(rawMemberId)
        : null;
    return memberId ? { type: 'roster', memberId } : { type: 'roster' };
  }

  if (root === 'elections') {
    const rawElectionId = decoded[1];
    const electionId = rawElectionId && /^\d+$/.test(rawElectionId) ? Number(rawElectionId) : null;
    return electionId ? { type: 'elections', electionId } : { type: 'elections' };
  }

  if (root === 'year-in-review') {
    const rawYear = decoded[1];
    const year = rawYear && /^\d{4}$/.test(rawYear) ? Number(rawYear) : null;
    return year ? { type: 'year_in_review', year } : { type: 'year_in_review' };
  }

  return null;
}
