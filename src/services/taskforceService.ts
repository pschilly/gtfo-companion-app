import {
  computeGradeTierPercentage,
  GTFO_SQUADRONS,
  normalizePortalCdnUrl,
  UNKNOWN_GRADE,
  UNKNOWN_GRADE_TITLE,
} from '../data/portalData';
import { stripHtml } from '../utils/formatters';
import { normalizeMemberCertificate } from '../utils/qualifications';
import {
  AdminDcsUcidSyncResponse,
  AdminMemberDetailResponse,
  AdminMemberUcidSyncResponse,
  AdminMemberUpdatePayload,
  AdminMemberUpdateResponse,
  EnlistmentApplicant,
  QualificationCourse,
  RibbonRackBadge,
  RosterManagementOptions,
  RosterMemberDetail,
  RosterMemberDetailResponse,
  RosterMemberPermissions,
  SquadronCallsignEntry,
  SquadronDetail,
  TaskForceMember,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface FetchRosterOptions {
  tier?: 'core' | 'community' | 'all';
  search?: string;
  squadron_id?: number | string;
}

export interface FetchRosterResponse {
  members: TaskForceMember[];
  total: number;
  coreCount: number;
  communityCount: number;
}

function normalizeRibbonRackBadges(raw: unknown): RibbonRackBadge[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((b: any) => ({
      id: Number(b?.id || 0),
      code: String(b?.code || ''),
      name: String(b?.name || ''),
      badgeUrl: normalizePortalCdnUrl(b?.badgeUrl || b?.badge_url, ''),
      variant: (b?.variant === 'co' || b?.variant === 'xo' || b?.variant === 'instructor'
        ? b.variant
        : 'standard') as 'standard' | 'instructor' | 'xo' | 'co',
      location: (b?.location === 'bottom' || b?.location === 'below' ? b.location : 'above') as
        | 'above'
        | 'below'
        | 'bottom',
      alignment: (b?.alignment === 'left' || b?.alignment === 'right' ? b.alignment : 'center') as
        | 'left'
        | 'center'
        | 'right',
      precedence: Number(b?.precedence ?? 0),
      kind: (b?.kind === 'support' || b?.kind === 'service' || b?.kind === 'special'
        ? b.kind
        : 'flight') as 'flight' | 'support' | 'service' | 'special',
      category: b?.category ? String(b.category) : null,
      supportSpecialty: b?.supportSpecialty || b?.support_specialty || null,
      airframe: b?.airframe ? String(b.airframe) : null,
      issuedAt: b?.issuedAt || b?.issued_at || null,
    }))
    .filter((b) => Boolean(b.badgeUrl));
}

/**
 * Fallback static squadron catalog if API is unreachable.
 */
function getStaticSquadronFallback(): SquadronDetail[] {
  return Object.values(GTFO_SQUADRONS).map((sq, idx) => ({
    id: idx + 1,
    slug: sq.code.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    code: sq.code,
    abbreviation: sq.code,
    name: sq.name,
    nickname: sq.nickname,
    role: sq.role,
    primaryAirframe: sq.primaryAirframe,
    description: `Official Global Task Force Overlord tactical aviation unit flying the ${sq.primaryAirframe}. Radio callsigns: ${sq.radioCallsign}.`,
    emblemUrl: normalizePortalCdnUrl(sq.emblemUrl, sq.emblemUrl),
    callsigns: sq.radioCallsign
      ? sq.radioCallsign.split(' / ').map((s) => ({
          callsign: s.trim(),
          purpose: sq.role,
          airframe: sq.primaryAirframe,
        }))
      : [],
    frequencies: [
      { name: 'Squadron Tactical', frequency: '251.000', modulation: 'AM' },
      { name: 'Flight Common', frequency: '254.000', modulation: 'AM' },
    ],
    pilotsCount: 12,
    airframes: [
      {
        id: idx + 1,
        name: sq.primaryAirframe,
        abbreviation: sq.code,
      },
    ],
    sortOrder: idx,
  }));
}

/**
 * Fetch all task force squadrons with full specs and CDN emblems.
 */
export const KNOWN_AIRFRAME_NAMES: Record<number | string, string> = {
  1: 'AH-64D Apache',
  2: 'CH-47F Chinook',
  3: 'OH-58D Kiowa Warrior',
  4: 'Ka-50 Blackshark 3',
  5: 'Mi-8MTV2 Magnificent Eight',
  6: 'Mi-24P Hind',
  7: 'SA-342M Gazelle',
  8: 'UH-1H Huey',
  9: 'A-4E Skyhawk',
  10: 'A-10A Thunderbolt',
  11: 'A-10C Thunderbolt II',
  12: 'AJS-37 Viggen',
  13: 'AV-8B Night Attack Harrier',
  14: 'F-4E Phantom II',
  15: 'F-5E Tigershark',
  16: 'F-14B Tomcat',
  17: 'F-15C Eagle',
  18: 'F-15E Strike Eagle',
  19: 'F-16 Viper',
  20: 'F/A-18C Hornet',
  21: 'Mirage 2000C',
  22: 'Mirage F1',
  23: 'JF-17 Thunder',
  24: 'MiG-15bis',
  25: 'MiG-19P Farmer',
  26: 'MiG-21bis',
  27: 'MiG-29A Fulcrum',
  28: 'Su-25T Frogfoot',
  29: 'Su-27 Flanker',
  30: 'Su-27 Flanker B',
  31: 'Su-33 Flanker D',
  32: 'C-130J-30 Hercules',
  35: 'MiG-29 Fulcrum',
  36: 'Su-25T Frogfoot',
  37: 'F-14A-135-GR Tomcat',
  38: 'Airframe Agnostic',
  43: 'F-14B Tomcat',
  45: 'F-100D',
  47: 'F-14A-95-GR Export',
  48: 'F-14B(U) Tomcat',
};

export async function fetchSquadrons(
  portalBaseUrl: string,
  token?: string
): Promise<SquadronDetail[]> {
  const url = `${portalBaseUrl.replace(/\/+$/, '')}/squadrons`;

  try {
    const data = await sendPortalApiRequest<Record<string, unknown>>(url, 'GET', undefined, token);
    if (Array.isArray(data.squadrons)) {
      return data.squadrons.map((sq: Record<string, unknown>) => {
        const parsedAirframes = Array.isArray(sq.airframes)
          ? sq.airframes.map((af: Record<string, unknown>) => ({
              id: Number(af.id || 0),
              name: String(af.name || ''),
              abbreviation: String(af.abbreviation || ''),
              dcsEntity: af.dcsEntity ? String(af.dcsEntity) : undefined,
              imageUrl: af.imageUrl ? normalizePortalCdnUrl(af.imageUrl, '') : null,
            }))
          : [];

        // Build lookup map for resolving airframe IDs or abbreviations to full names
        const afLookup = new Map<string, string>();
        parsedAirframes.forEach((af) => {
          if (af.id) afLookup.set(String(af.id), af.name);
          if (af.abbreviation) afLookup.set(af.abbreviation.toLowerCase(), af.name);
          if (af.dcsEntity) afLookup.set(af.dcsEntity.toLowerCase(), af.name);
        });

        const primaryAf = sq.primaryAirframe
          ? String(sq.primaryAirframe)
          : parsedAirframes[0]?.name || null;

        const parsedCallsigns: SquadronCallsignEntry[] = Array.isArray(sq.callsigns)
          ? sq.callsigns
              .map((item: any): SquadronCallsignEntry | null => {
                if (typeof item === 'string') {
                  const str = item.trim();
                  return str ? { callsign: str, purpose: null, airframe: primaryAf } : null;
                }
                if (item && typeof item === 'object') {
                  const csName = String(item.callsign || item.name || '').trim();
                  if (!csName) return null;

                  const rawAf = item.airframe ?? item.plane ?? item.airframe_id;
                  let resolvedPlane: string | null = null;
                  if (rawAf !== undefined && rawAf !== null) {
                    const rawStr = String(rawAf).trim();
                    if (/^\d+$/.test(rawStr)) {
                      const num = Number(rawStr);
                      resolvedPlane =
                        afLookup.get(rawStr) ||
                        KNOWN_AIRFRAME_NAMES[num] ||
                        primaryAf ||
                        null;
                    } else if (rawStr) {
                      resolvedPlane =
                        afLookup.get(rawStr.toLowerCase()) ||
                        (rawStr !== '0' ? rawStr : null) ||
                        primaryAf ||
                        null;
                    }
                  }

                  if (!resolvedPlane && primaryAf) {
                    resolvedPlane = primaryAf;
                  }

                  return {
                    callsign: csName,
                    purpose: item.purpose
                      ? String(item.purpose)
                      : item.tasking
                      ? String(item.tasking)
                      : null,
                    airframe: resolvedPlane,
                  };
                }
                return null;
              })
              .filter((c: any): c is SquadronCallsignEntry => Boolean(c && c.callsign))
          : [];

        return {
          id: Number(sq.id || 0),
          slug: String(sq.slug || ''),
          code: String(sq.code || sq.abbreviation || sq.name || ''),
          abbreviation: String(sq.abbreviation || sq.code || ''),
          name: String(sq.name || ''),
          nickname: sq.nickname ? String(sq.nickname) : null,
          role: String(sq.role || 'Multi-Role Squadron'),
          primaryAirframe: primaryAf,
          description: sq.description ? String(sq.description) : null,
          emblemUrl: normalizePortalCdnUrl(
            sq.emblemUrl || sq.emblem_url || sq.logoUrl || sq.imageUrl,
            'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
          ),
          callsigns: parsedCallsigns,
          frequencies: Array.isArray(sq.frequencies) ? sq.frequencies : [],
          liveries: Array.isArray(sq.liveries) ? sq.liveries.map(String) : [],
          discordRole: sq.discordRole ? String(sq.discordRole) : null,
          pilotsCount: Number(sq.pilotsCount || 0),
          airframes: parsedAirframes,
          sortOrder: Number(sq.sortOrder || 0),
        };
      });
    }
  } catch (err) {
    console.warn('fetchSquadrons error, falling back to static roster:', err);
  }

  return getStaticSquadronFallback();
}

/**
 * Fetch task force members roster from the portal API.
 */
export async function fetchTaskForceRoster(
  portalBaseUrl: string,
  options?: FetchRosterOptions,
  token?: string
): Promise<FetchRosterResponse> {
  const query = new URLSearchParams();
  if (options?.tier && options.tier !== 'all') {
    query.set('tier', options.tier);
  }
  if (options?.search) {
    query.set('search', options.search);
  }
  if (options?.squadron_id) {
    query.set('squadron_id', String(options.squadron_id));
  }

  const queryString = query.toString();
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const url = `${cleanBase}/roster${queryString ? `?${queryString}` : ''}`;

  try {
    const data = await sendPortalApiRequest<Record<string, unknown>>(url, 'GET', undefined, token);
    if (Array.isArray(data.members)) {
      const members: TaskForceMember[] = data.members.map((u: Record<string, unknown>) => {
        const rawAdmin = Array.isArray(u.adminPositions)
          ? u.adminPositions
          : Array.isArray(u.admin_positions)
          ? u.admin_positions
          : [];
        const adminPositions = rawAdmin.map((p) => String(p || '')).filter(Boolean);

        return {
          id: Number(u.id || 0),
          name: String(u.name || u.callsign || 'Aviator'),
          callsign: String(u.callsign || u.name || 'Aviator'),
          discordId: u.discordId ? String(u.discordId) : null,
          group: String(u.group || (u.isCore ? 'CORE' : 'Community')),
          tier: String(u.tier || (u.isCore ? 'CORE' : 'Community')),
          isCore: Boolean(u.isCore),
          status: String(u.status || 'Active'),
          avatar: u.avatar ? normalizePortalCdnUrl(u.avatar, '') : null,
          grade: String(u.grade || UNKNOWN_GRADE),
          gradeName: String(u.gradeName || UNKNOWN_GRADE_TITLE),
          rank: String(u.rank || u.gradeName || UNKNOWN_GRADE_TITLE),
          insigniaUrl: u.insigniaUrl ? normalizePortalCdnUrl(u.insigniaUrl, '') : null,
          squadron: u.squadron ? String(u.squadron) : null,
          squadronAbbreviation: u.squadronAbbreviation ? String(u.squadronAbbreviation) : null,
          squadronEmblemUrl: u.squadronEmblemUrl ? normalizePortalCdnUrl(u.squadronEmblemUrl, '') : null,
          position: u.position ? String(u.position) : 'Aviator',
          flightIdentifier: u.flightIdentifier ? String(u.flightIdentifier) : null,
          primaryAirframe: u.primaryAirframe ? String(u.primaryAirframe) : null,
          primaryAirframeAbbreviation: u.primaryAirframeAbbreviation
            ? String(u.primaryAirframeAbbreviation)
            : null,
          adminPositions,
          primaryAdminPosition: u.primaryAdminPosition
            ? String(u.primaryAdminPosition)
            : adminPositions[0] || null,
          isCouncil: Boolean(u.isCouncil || u.isCouncilMember || u.is_council || u.is_council_member),
          isCouncilMember: Boolean(u.isCouncil || u.isCouncilMember || u.is_council || u.is_council_member),
          isLeadership: Boolean(u.isLeadership || u.isSquadronLeader || u.is_leadership || u.is_squadron_leader),
          isSquadronLeader: Boolean(u.isLeadership || u.isSquadronLeader || u.is_leadership || u.is_squadron_leader),
          isSpecialist: Boolean(u.isSpecialist || u.is_specialist),
          ribbons: Array.isArray(u.ribbons)
            ? u.ribbons.map((r: any) => ({
                id: Number(r.id || 0),
                name: String(r.name || 'Award'),
                description: r.description ? stripHtml(String(r.description)) : null,
                ribbonUrl: normalizePortalCdnUrl(r.ribbonUrl || r.ribbon_url, ''),
                medalUrl: r.medalUrl || r.medal_url ? normalizePortalCdnUrl(r.medalUrl || r.medal_url, '') : null,
                issueCount: Number(r.issueCount || r.issue_count || 1),
                numeralAlignment: String(r.numeralAlignment || r.numeral_alignment || 'center'),
                numeralUrl: r.numeralUrl || r.numeral_url ? normalizePortalCdnUrl(r.numeralUrl || r.numeral_url, '') : null,
              }))
            : [],
          ribbonRackBadges: normalizeRibbonRackBadges(u.ribbonRackBadges ?? u.ribbon_rack_badges),
          ribbonRackUrl: u.ribbonRackUrl || u.ribbon_rack_url ? normalizePortalCdnUrl(String(u.ribbonRackUrl || u.ribbon_rack_url), '') : null,
          xp: Number(u.xp || 0),
          enlistedAt: u.enlistedAt ? String(u.enlistedAt) : null,
          certificatesCount: Number(u.certificatesCount || 0),
          awardsCount: Number(u.awardsCount || 0),
        };
      });

      return {
        members,
        total: Number(data.total || members.length),
        coreCount: Number(data.coreCount || members.filter((m) => m.isCore).length),
        communityCount: Number(data.communityCount || members.filter((m) => !m.isCore).length),
      };
    }
  } catch (err) {
    console.warn('fetchTaskForceRoster error:', err);
  }

  return {
    members: [],
    total: 0,
    coreCount: 0,
    communityCount: 0,
  };
}

/**
 * Fetch full qualifications catalog with hops and benchmarks for the LMS zone.
 */
export async function fetchQualificationsCatalog(
  portalBaseUrl: string,
  token?: string
): Promise<QualificationCourse[]> {
  const url = `${portalBaseUrl.replace(/\/+$/, '')}/qualifications`;

  try {
    const data = await sendPortalApiRequest<Record<string, unknown>>(url, 'GET', undefined, token);
    if (Array.isArray(data.qualifications)) {
      return data.qualifications.map((q: Record<string, unknown>) => ({
        id: Number(q.id || 0),
        code: String(q.code || ''),
        name: String(q.name || ''),
        slug: String(q.slug || ''),
        category: String(q.category || 'General Qualification'),
        description: q.description ? String(q.description) : null,
        airframe: q.airframe ? String(q.airframe) : null,
        airframeAbbreviation: q.airframeAbbreviation ? String(q.airframeAbbreviation) : null,
        airframes: Array.isArray(q.airframes) ? q.airframes.map(String) : [],
        awardedRole: q.awardedRole ? String(q.awardedRole) : null,
        inTrainingDiscordRole:
          q.inTrainingDiscordRole || q.in_training_discord_role
            ? String(q.inTrainingDiscordRole || q.in_training_discord_role)
            : null,
        badgeUrl:
          q.badgeUrl || q.badge_url
            ? normalizePortalCdnUrl(String(q.badgeUrl || q.badge_url), '')
            : null,
        instructorBadgeUrl:
          q.instructorBadgeUrl || q.instructor_badge_url
            ? normalizePortalCdnUrl(String(q.instructorBadgeUrl || q.instructor_badge_url), '')
            : null,
        xoBadgeUrl:
          q.xoBadgeUrl || q.xo_badge_url
            ? normalizePortalCdnUrl(String(q.xoBadgeUrl || q.xo_badge_url), '')
            : null,
        coBadgeUrl:
          q.coBadgeUrl || q.co_badge_url
            ? normalizePortalCdnUrl(String(q.coBadgeUrl || q.co_badge_url), '')
            : null,
        badgeLocation: (q.badgeLocation === 'below' || q.badge_location === 'below' ? 'below' : 'above') as
          | 'above'
          | 'below',
        badgeAlignment: (() => {
          const val = String(q.badgeAlignment ?? q.badge_alignment ?? 'center');
          return val === 'left' || val === 'right' ? val : 'center';
        })() as 'left' | 'center' | 'right',
        badgePrecedence: Number(q.badgePrecedence ?? q.badge_precedence ?? 0),
        xpValue: Number(q.xpValue || q.xp_value || 0),
        requirements: Array.isArray(q.requirements)
          ? q.requirements.map((r: Record<string, unknown>) => ({
              skill: String(r.skill || 'Requirement'),
              benchmarks: String(r.benchmarks || ''),
            }))
          : [],
        totalHops: Number(q.totalHops || 0),
        sortOrder: Number(q.sortOrder || 0),
      }));
    }
  } catch (err) {
    console.warn('fetchQualificationsCatalog error:', err);
  }

  return [];
}

const DEFAULT_ROSTER_PERMISSIONS: RosterMemberPermissions = {
  can_manage_member: false,
  can_update_status: false,
  can_update_group: false,
  can_change_callsign: false,
  can_manage_xp: false,
  can_assign_squadron: false,
  can_dismiss_squadron: false,
  can_override_squadron_qualification: false,
  can_issue_award: false,
  can_add_service_record: false,
  can_delete_service_record: false,
  can_issue_certificate: false,
  can_remove_certificate: false,
  can_manage_airframes: false,
  is_council: false,
  is_super_admin: false,
};

async function fetchCompanionJson<T>(endpoint: string, token?: string): Promise<T> {
  return await sendPortalApiRequest<T>(endpoint, 'GET', undefined, token);
}

function normalizeRosterMemberDetail(raw: any): RosterMemberDetail {
  const gp = raw.gradeProgression || raw.grade_progression || null;
  let normalizedGp: RosterMemberDetail['gradeProgression'] = null;
  if (gp) {
    const currentXp = Number(gp.currentXp ?? gp.current_xp ?? raw.xp ?? 0);
    const currentGradeXp = Number(gp.currentGradeXp ?? gp.current_grade_xp ?? 0);
    const rawNextGradeXp = gp.nextGradeXp ?? gp.next_grade_xp;
    const nextGradeXp =
      rawNextGradeXp !== null && rawNextGradeXp !== undefined ? Number(rawNextGradeXp) : null;
    const isMaxGrade = Boolean(gp.isMaxGrade ?? gp.is_max_grade);
    const rawTierPct = gp.tierPercentage ?? gp.tier_percentage;
    const tierPercentage =
      typeof rawTierPct === 'number' && Number.isFinite(rawTierPct)
        ? Math.min(100, Math.max(0, rawTierPct))
        : isMaxGrade
        ? 100
        : computeGradeTierPercentage(currentXp, currentGradeXp, nextGradeXp);
    const rawPct = gp.percentage;
    const percentage =
      typeof rawPct === 'number' && Number.isFinite(rawPct) ? rawPct : tierPercentage;

    normalizedGp = {
      currentGrade: String(gp.currentGrade || gp.current_grade || raw.grade || UNKNOWN_GRADE),
      currentGradeName: String(
        gp.currentGradeName || gp.current_grade_name || raw.gradeName || UNKNOWN_GRADE_TITLE
      ),
      currentXp,
      currentGradeXp,
      currentInsigniaUrl: gp.currentInsigniaUrl
        ? normalizePortalCdnUrl(gp.currentInsigniaUrl, '')
        : null,
      nextGrade: gp.nextGrade ? String(gp.nextGrade) : null,
      nextGradeName: gp.nextGradeName ? String(gp.nextGradeName) : null,
      nextGradeXp,
      nextInsigniaUrl: gp.nextInsigniaUrl
        ? normalizePortalCdnUrl(gp.nextInsigniaUrl, '')
        : null,
      remainingXp: Number(gp.remainingXp ?? gp.remaining_xp ?? 0),
      percentage,
      tierPercentage,
      isMaxGrade,
      perks: Array.isArray(gp.perks) ? gp.perks.map(String) : [],
      nextPerks: Array.isArray(gp.nextPerks) ? gp.nextPerks.map(String) : [],
    };
  }

  const adminPositions = Array.isArray(raw.adminPositions ?? raw.admin_positions)
    ? (raw.adminPositions ?? raw.admin_positions).map(String).filter(Boolean)
    : [];

  return {
    id: Number(raw.id || 0),
    name: String(raw.name || raw.callsign || 'Aviator'),
    callsign: String(raw.callsign || raw.name || 'Aviator'),
    slug: raw.slug ? String(raw.slug) : null,
    discordId: raw.discordId ? String(raw.discordId) : null,
    hasDcsUcid: Boolean(raw.hasDcsUcid ?? raw.flightStats?.has_ucid ?? false),
    group: String(raw.group || (raw.isCore ? 'CORE' : 'Community')),
    tier: String(raw.tier || (raw.isCore ? 'CORE' : 'Community')),
    isCore: Boolean(raw.isCore),
    status: String(raw.status || 'active'),
    statusLabel: String(raw.statusLabel || raw.status || 'Active'),
    statusColor: String(raw.statusColor || 'gray'),
    avatar: raw.avatar ? normalizePortalCdnUrl(raw.avatar, '') : null,
    grade: String(raw.grade || UNKNOWN_GRADE),
    gradeName: String(raw.gradeName || UNKNOWN_GRADE_TITLE),
    rank: String(raw.rank || raw.gradeName || UNKNOWN_GRADE_TITLE),
    insigniaUrl: raw.insigniaUrl ? normalizePortalCdnUrl(raw.insigniaUrl, '') : null,
    squadron: raw.squadron ? String(raw.squadron) : null,
    squadronId: raw.squadronId ? Number(raw.squadronId) : null,
    squadronAbbreviation: raw.squadronAbbreviation ? String(raw.squadronAbbreviation) : null,
    squadronNickname: raw.squadronNickname ? String(raw.squadronNickname) : null,
    squadronRole: raw.squadronRole ? String(raw.squadronRole) : null,
    squadronEmblemUrl: raw.squadronEmblemUrl
      ? normalizePortalCdnUrl(raw.squadronEmblemUrl, '')
      : null,
    position: raw.position ? String(raw.position) : 'Aviator',
    positionCode: raw.positionCode ? String(raw.positionCode) : null,
    flightIdentifier: raw.flightIdentifier ? String(raw.flightIdentifier) : null,
    primaryAirframe: raw.primaryAirframe ? String(raw.primaryAirframe) : null,
    primaryAirframeAbbreviation: raw.primaryAirframeAbbreviation
      ? String(raw.primaryAirframeAbbreviation)
      : null,
    squadrons: Array.isArray(raw.squadrons)
      ? raw.squadrons.map((sq: any) => ({
          id: Number(sq.id || 0),
          name: String(sq.name || ''),
          abbreviation: sq.abbreviation ? String(sq.abbreviation) : null,
          nickname: sq.nickname ? String(sq.nickname) : null,
          role: sq.role ? String(sq.role) : null,
          emblemUrl: sq.emblemUrl ? normalizePortalCdnUrl(sq.emblemUrl, '') : null,
          position: String(sq.position || 'Aviator'),
          positionCode: sq.positionCode ? String(sq.positionCode) : null,
          flightIdentifier: sq.flightIdentifier ? String(sq.flightIdentifier) : null,
        }))
      : [],
    adminPositions,
    adminPositionDetails: Array.isArray(raw.adminPositionDetails) ? raw.adminPositionDetails : [],
    primaryAdminPosition: raw.primaryAdminPosition
      ? String(raw.primaryAdminPosition)
      : adminPositions[0] || null,
    isCouncil: Boolean(raw.isCouncil || raw.isCouncilMember),
    isCouncilMember: Boolean(raw.isCouncil || raw.isCouncilMember),
    isLeadership: Boolean(raw.isLeadership || raw.isSquadronLeader),
    isSquadronLeader: Boolean(raw.isLeadership || raw.isSquadronLeader),
    isSpecialist: Boolean(raw.isSpecialist),
    ribbons: Array.isArray(raw.ribbons)
      ? raw.ribbons.map((r: any) => ({
          id: Number(r.id || 0),
          name: String(r.name || 'Award'),
          description: r.description ? stripHtml(String(r.description)) : null,
          ribbonUrl: normalizePortalCdnUrl(r.ribbonUrl || r.ribbon_url, ''),
          medalUrl:
            r.medalUrl || r.medal_url ? normalizePortalCdnUrl(r.medalUrl || r.medal_url, '') : null,
          issueCount: Number(r.issueCount || r.issue_count || 1),
          numeralAlignment: String(r.numeralAlignment || r.numeral_alignment || 'center'),
          numeralUrl:
            r.numeralUrl || r.numeral_url
              ? normalizePortalCdnUrl(r.numeralUrl || r.numeral_url, '')
              : null,
        }))
      : [],
    ribbonRackBadges: normalizeRibbonRackBadges(raw.ribbonRackBadges ?? raw.ribbon_rack_badges),
    ribbonRackUrl:
      raw.ribbonRackUrl || raw.ribbon_rack_url
        ? normalizePortalCdnUrl(String(raw.ribbonRackUrl || raw.ribbon_rack_url), '')
        : null,
    xp: Number(raw.xp || 0),
    roles: Array.isArray(raw.roles) ? raw.roles.map(String) : [],
    gradeProgression: normalizedGp,
    enlistedAt: raw.enlistedAt ? String(raw.enlistedAt) : null,
    appliedAt: raw.appliedAt ? String(raw.appliedAt) : null,
    timeServedMonths: typeof raw.timeServedMonths === 'number' ? raw.timeServedMonths : undefined,
    timeServedLabel: raw.timeServedLabel ? String(raw.timeServedLabel) : undefined,
    certificatesCount: Number(raw.certificatesCount || 0),
    awardsCount: Number(raw.awardsCount || 0),
    qualifiedAirframes: Array.isArray(raw.qualifiedAirframes)
      ? raw.qualifiedAirframes.map((af: any) => ({
          id: Number(af.id || 0),
          name: String(af.name || ''),
          abbreviation: String(af.abbreviation || ''),
          dcsEntity: String(af.dcsEntity || af.dcs_entity || ''),
          imageUrl: af.imageUrl || af.image_url ? normalizePortalCdnUrl(af.imageUrl || af.image_url, '') : null,
          isPrimary: Boolean(af.isPrimary ?? af.is_primary),
          isPilot: Boolean(af.isPilot ?? af.is_pilot),
          isCrew: Boolean(af.isCrew ?? af.is_crew),
          isInstructor: Boolean(af.isInstructor ?? af.is_instructor),
          role: String(af.role || 'pilot'),
          roleLabel: String(af.roleLabel || af.role_label || 'Pilot'),
          status: String(af.status || 'qualified'),
          discordRole: af.discordRole || af.discord_role,
          squadron: af.squadron ? String(af.squadron) : undefined,
        }))
      : [],
    certificates: Array.isArray(raw.certificates)
      ? raw.certificates.map((cert: any, idx: number) =>
          normalizeMemberCertificate((cert || {}) as Record<string, unknown>, idx)
        )
      : [],
    awards: Array.isArray(raw.awards)
      ? raw.awards.map((aw: any) => ({
          ...aw,
          ribbonUrl: aw.ribbonUrl || aw.ribbon_url ? normalizePortalCdnUrl(aw.ribbonUrl || aw.ribbon_url, '') : null,
          medalUrl: aw.medalUrl || aw.medal_url ? normalizePortalCdnUrl(aw.medalUrl || aw.medal_url, '') : null,
          numeralAlignment: String(aw.numeralAlignment || aw.numeral_alignment || 'center'),
          numeralUrl:
            aw.numeralUrl || aw.numeral_url
              ? normalizePortalCdnUrl(aw.numeralUrl || aw.numeral_url, '')
              : null,
        }))
      : [],
    serviceRecords: Array.isArray(raw.serviceRecords) ? raw.serviceRecords : [],
    serviceRecordStats: raw.serviceRecordStats || {
      totalRsvps: 0,
      attended: 0,
      absent: 0,
      pending: 0,
      rate: null,
      rateFormatted: 'N/A',
      totalEntries: Array.isArray(raw.serviceRecords) ? raw.serviceRecords.length : 0,
    },
    flightStats: raw.flightStats || null,
    dcsAvailable: raw.dcsAvailable !== undefined ? Boolean(raw.dcsAvailable) : true,
    bravoZulu: Array.isArray(raw.bravoZulu) ? raw.bravoZulu : [],
    bravoZuluCount:
      typeof raw.bravoZuluCount === 'number'
        ? raw.bravoZuluCount
        : Array.isArray(raw.bravoZulu)
          ? raw.bravoZulu.length
          : 0,
    evaluationReports: Array.isArray(raw.evaluationReports ?? raw.evaluation_reports)
      ? ((raw.evaluationReports ?? raw.evaluation_reports) as any[])
      : [],
    evaluationReportsCount:
      typeof raw.evaluationReportsCount === 'number'
        ? raw.evaluationReportsCount
        : Array.isArray(raw.evaluationReports ?? raw.evaluation_reports)
          ? (raw.evaluationReports ?? raw.evaluation_reports).length
          : 0,
    portalUrl: raw.portalUrl ? String(raw.portalUrl) : null,
  };
}

/**
 * Fetch an elaborated Task Force Roster member dossier, with graceful fallback from summary/member dossier.
 */
export async function fetchRosterMemberDetail(
  portalBaseUrl: string,
  memberId: number,
  options?: {
    viewerDiscordId?: string;
    fallbackSummary?: TaskForceMember | null;
    token?: string;
  }
): Promise<RosterMemberDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const query = new URLSearchParams();
  if (options?.viewerDiscordId) {
    query.set('discord_id', options.viewerDiscordId);
  }
  const qs = query.toString() ? `?${query.toString()}` : '';
  const endpoint = `${cleanBase}/roster/${memberId}${qs}`;

  try {
    const res = await fetchCompanionJson<RosterMemberDetailResponse>(endpoint, options?.token);
    if (res && res.member) {
      return {
        success: Boolean(res.success ?? true),
        member: normalizeRosterMemberDetail(res.member),
        viewer_permissions: {
          ...DEFAULT_ROSTER_PERMISSIONS,
          ...(res.viewer_permissions || {}),
        },
        portal_url: res.portal_url ?? res.member.portalUrl ?? null,
      };
    }
  } catch (err) {
    console.warn('fetchRosterMemberDetail failed, attempting fallback enrichment:', err);
  }

  const summary = options?.fallbackSummary;
  let memberDossierRaw: Record<string, any> | null = null;
  if (summary?.discordId) {
    try {
      memberDossierRaw = await fetchCompanionJson<Record<string, any>>(
        `${cleanBase}/member/${encodeURIComponent(String(summary.discordId))}`,
        options?.token
      );
    } catch {
      memberDossierRaw = null;
    }
  }

  if (summary || memberDossierRaw) {
    const merged = normalizeRosterMemberDetail({
      ...(summary || {}),
      id: summary?.id ?? memberId,
      name: summary?.name ?? memberDossierRaw?.callsign ?? 'Aviator',
      callsign: summary?.callsign ?? memberDossierRaw?.callsign ?? 'Aviator',
      gradeProgression: memberDossierRaw?.gradeProgression ?? null,
      qualifiedAirframes: memberDossierRaw?.qualifiedAirframes ?? [],
      certificates: memberDossierRaw?.certificates ?? [],
      awards: memberDossierRaw?.awards ?? [],
      serviceRecords: memberDossierRaw?.serviceRecords ?? [],
      serviceRecordStats: memberDossierRaw?.serviceRecordStats ?? undefined,
      hasDcsUcid: Boolean(memberDossierRaw?.dcsUcid),
    });

    return {
      success: true,
      member: merged,
      viewer_permissions: DEFAULT_ROSTER_PERMISSIONS,
      portal_url: null,
    };
  }

  throw new Error('Unable to load member dossier from the Task Force portal.');
}

export interface FetchRosterApplicantsResponse {
  success: boolean;
  count: number;
  applicants: EnlistmentApplicant[];
}

export interface ProcessApplicantResponse {
  success: boolean;
  message?: string;
  error?: string;
  applicant_id?: number;
}

/**
 * Fetch pending Task Force enlistment applications (Council / S1 only).
 */
export async function fetchRosterApplicants(
  baseUrl: string,
  token?: string
): Promise<EnlistmentApplicant[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const res = await sendPortalApiRequest<FetchRosterApplicantsResponse>(
    `${cleanBase}/roster/applicants`,
    'GET',
    undefined,
    token
  );
  if (!res?.success || !Array.isArray(res.applicants)) {
    return [];
  }
  return res.applicants;
}

/**
 * Approve a pending enlistment application (transfers to 42nd Holding Squadron & runs Discord onboarding).
 */
export async function approveRosterApplicant(
  baseUrl: string,
  applicantId: number,
  token?: string
): Promise<ProcessApplicantResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<ProcessApplicantResponse>(
    `${cleanBase}/roster/applicants/${applicantId}/approve`,
    'POST',
    {},
    token
  );
}

/**
 * Deny a pending enlistment application with an optional note.
 */
export async function denyRosterApplicant(
  baseUrl: string,
  applicantId: number,
  reason: string | undefined,
  token?: string
): Promise<ProcessApplicantResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<ProcessApplicantResponse>(
    `${cleanBase}/roster/applicants/${applicantId}/deny`,
    'POST',
    reason && reason.trim() ? { reason: reason.trim() } : {},
    token
  );
}

export interface MemberActionApiResponse {
  success: boolean;
  message?: string;
  error?: string;
  requires_override?: boolean;
  callsign?: string;
  xp?: number;
  discord_updated?: boolean;
  discord_error?: string | null;
}

export async function fetchRosterManagementOptions(
  baseUrl: string,
  token?: string
): Promise<RosterManagementOptions> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    options?: RosterManagementOptions;
  }>(`${cleanBase}/roster/management-options`, 'GET', undefined, token);

  return (
    res?.options ?? {
      awards: [],
      squadrons: [],
      certificates: [],
      service_record_types: [],
      available_positions: [],
      airframes: [],
    }
  );
}

export async function updateMemberRosterGroup(
  baseUrl: string,
  memberId: number,
  group: 'core' | 'community',
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/group`,
    'POST',
    { group },
    token
  );
}

export async function fetchAdminMember(
  baseUrl: string,
  memberId: number,
  token?: string
): Promise<AdminMemberDetailResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AdminMemberDetailResponse>(
    `${cleanBase}/admin/members/${memberId}`,
    'GET',
    undefined,
    token
  );
}

export async function updateAdminMember(
  baseUrl: string,
  memberId: number,
  payload: AdminMemberUpdatePayload,
  token?: string
): Promise<AdminMemberUpdateResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AdminMemberUpdateResponse>(
    `${cleanBase}/admin/members/${memberId}`,
    'PATCH',
    payload,
    token
  );
}

export async function deleteAdminMember(
  baseUrl: string,
  memberId: number,
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/admin/members/${memberId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function syncAdminMemberUcid(
  baseUrl: string,
  memberId: number,
  token?: string
): Promise<AdminMemberUcidSyncResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AdminMemberUcidSyncResponse>(
    `${cleanBase}/admin/members/${memberId}/sync-ucid`,
    'POST',
    {},
    token
  );
}

export async function syncAllDcsUcids(
  baseUrl: string,
  token?: string
): Promise<AdminDcsUcidSyncResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<AdminDcsUcidSyncResponse>(
    `${cleanBase}/admin/dcs-ucid-sync`,
    'POST',
    {},
    token
  );
}

export async function updateMemberRosterPositions(
  baseUrl: string,
  memberId: number,
  positions: string[],
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/positions`,
    'POST',
    { positions },
    token
  );
}

export async function assignMemberSquadron(
  baseUrl: string,
  memberId: number,
  squadronId: number,
  overrideQualifications = false,
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/squadron`,
    'POST',
    {
      squadron_id: squadronId,
      override_qualifications: overrideQualifications,
    },
    token
  );
}

export async function dismissMemberSquadron(
  baseUrl: string,
  memberId: number,
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/squadron`,
    'DELETE',
    undefined,
    token
  );
}

export async function changeMemberCallsign(
  baseUrl: string,
  memberId: number,
  payload: { name: string; reason: string; update_discord?: boolean },
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/callsign`,
    'POST',
    payload,
    token
  );
}

export async function adjustMemberXp(
  baseUrl: string,
  memberId: number,
  payload: { mode: 'add' | 'deduct'; amount: number; reason: string },
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/xp`,
    'POST',
    payload,
    token
  );
}

export async function issueMemberAward(
  baseUrl: string,
  memberId: number,
  payload: {
    award_id: number;
    issued_at?: string;
    citation?: string;
    announce_discord?: boolean;
  },
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/awards`,
    'POST',
    payload,
    token
  );
}

export async function issueMemberCertificate(
  baseUrl: string,
  memberId: number,
  payload: {
    certificate_id: number;
    started_at?: string;
    completed_at?: string;
    issued_at?: string;
  },
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/certificates`,
    'POST',
    payload,
    token
  );
}

export async function removeMemberCertificate(
  baseUrl: string,
  memberId: number,
  certificateId: number,
  token?: string
): Promise<
  MemberActionApiResponse & {
    removed_airframes?: string[];
    certificates?: unknown[];
    airframes?: unknown[];
  }
> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<
    MemberActionApiResponse & {
      removed_airframes?: string[];
      certificates?: unknown[];
      airframes?: unknown[];
    }
  >(`${cleanBase}/roster/${memberId}/certificates/${certificateId}`, 'DELETE', undefined, token);
}

export async function addMemberServiceRecord(
  baseUrl: string,
  memberId: number,
  payload: { type: string; details: string },
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/service-records`,
    'POST',
    payload,
    token
  );
}

export async function deleteMemberServiceRecord(
  baseUrl: string,
  memberId: number,
  serviceRecordId: number | string,
  token?: string
): Promise<MemberActionApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse>(
    `${cleanBase}/roster/${memberId}/service-records/${serviceRecordId}`,
    'DELETE',
    undefined,
    token
  );
}

export interface MemberAirframeMutationPayload {
  status?: 'qualified' | 'in_training';
  is_primary?: boolean;
  is_pilot?: boolean;
  is_crew?: boolean;
  is_instructor?: boolean;
}

export async function assignMemberAirframe(
  baseUrl: string,
  memberId: number,
  payload: MemberAirframeMutationPayload & { airframe_id: number },
  token?: string
): Promise<MemberActionApiResponse & { airframes?: unknown[] }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse & { airframes?: unknown[] }>(
    `${cleanBase}/roster/${memberId}/airframes`,
    'POST',
    payload,
    token
  );
}

export async function updateMemberAirframe(
  baseUrl: string,
  memberId: number,
  airframeId: number,
  payload: MemberAirframeMutationPayload,
  token?: string
): Promise<MemberActionApiResponse & { airframes?: unknown[] }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse & { airframes?: unknown[] }>(
    `${cleanBase}/roster/${memberId}/airframes/${airframeId}`,
    'PATCH',
    payload,
    token
  );
}

export async function removeMemberAirframe(
  baseUrl: string,
  memberId: number,
  airframeId: number,
  token?: string
): Promise<MemberActionApiResponse & { airframes?: unknown[] }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberActionApiResponse & { airframes?: unknown[] }>(
    `${cleanBase}/roster/${memberId}/airframes/${airframeId}`,
    'DELETE',
    undefined,
    token
  );
}

