import {
  AdminPositionDetail,
  AtcFlightPlanPackage,
  CalendarEventCategory,
  CompanionPermissions,
  CompanionSectionKey,
  DiscordUserSession,
  MemberAward,
  MemberCertificate,
  MemberGradeLevel,
  MemberPortalProfile,
  QualifiedAirframe,
  SquadronAssignment,
  UserTier,
} from '../types';
import { normalizeHomeLayout } from '../services/homeLayoutService';
import { extractWalkthroughStateFromPreferences } from '../services/walkthroughService';
import { normalizeMemberCertificate } from '../utils/qualifications';

export const GTFO_GRADE_META: Record<
  MemberGradeLevel,
  {
    grade: MemberGradeLevel;
    title: string;
    xpRequired: number;
    monthsRequired: number;
    iconUrl: string;
    notes: string;
  }
> = {
  G0: {
    grade: 'G0',
    title: 'Grade 0 // Candidate',
    xpRequired: 0,
    monthsRequired: 0,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JQS4NS26RB05EKQ8NRVMQ.png',
    notes: 'Starting point for new members of Global Task Force Overlord.',
  },
  G1: {
    grade: 'G1',
    title: 'Grade 1 // Aviator',
    xpRequired: 1000,
    monthsRequired: 1,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JWNB6VGVHVC6269QM5870.png',
    notes: 'Awarded upon completion of Basic Check Flight (1,000 XP).',
  },
  G2: {
    grade: 'G2',
    title: 'Grade 2',
    xpRequired: 25000,
    monthsRequired: 3,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JX0ZSXAREZJH35W4G027K.png',
    notes: '25,000 XP Service Milestone',
  },
  G3: {
    grade: 'G3',
    title: 'Grade 3',
    xpRequired: 50000,
    monthsRequired: 6,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JXNJPE8S8Q9DJX6NRKGQ9.png',
    notes: '50,000 XP Service Milestone',
  },
  G4: {
    grade: 'G4',
    title: 'Grade 4',
    xpRequired: 75000,
    monthsRequired: 9,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JYBM85BC9PGP5963PEEF2.png',
    notes: '75,000 XP Service Milestone',
  },
  G5: {
    grade: 'G5',
    title: 'Grade 5',
    xpRequired: 125000,
    monthsRequired: 12,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JYSS7TBZMSN0SR8KGFHZS.png',
    notes: '125,000 XP Service Milestone',
  },
  G6: {
    grade: 'G6',
    title: 'Grade 6',
    xpRequired: 175000,
    monthsRequired: 18,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69JZ4KK67ZJ8PCYGHN1AY5M.png',
    notes: '175,000 XP Service Milestone',
  },
  G7: {
    grade: 'G7',
    title: 'Grade 7',
    xpRequired: 225000,
    monthsRequired: 24,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69K3H4DQYY3AM3MJRAWZ6HZ.png',
    notes: '225,000 XP Service Milestone',
  },
  G8: {
    grade: 'G8',
    title: 'Grade 8',
    xpRequired: 300000,
    monthsRequired: 30,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69K3XWENT6MBF8B321S70DP.png',
    notes: '300,000 XP Service Milestone',
  },
  G9: {
    grade: 'G9',
    title: 'Grade 9',
    xpRequired: 375000,
    monthsRequired: 36,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69K4ACEZ7A46VPQQ2M66NTY.png',
    notes: '375,000 XP Service Milestone',
  },
  G10: {
    grade: 'G10',
    title: 'Grade 10',
    xpRequired: 450000,
    monthsRequired: 42,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K69K4Q360G9WXH4N185RXSB1.png',
    notes: '450,000 XP Senior Task Force Milestone',
  },
  G11: {
    grade: 'G11',
    title: 'Grade 11',
    xpRequired: 900000,
    monthsRequired: 48,
    iconUrl: 'https://cdn.globaltaskforceoverlord.org/rank-insignia/01K84AQXEM0E6H008TFDN3XKCT.png',
    notes: '900,000 XP Command & Veteran Milestone',
  },
};

export function computeGradeTierPercentage(
  currentXp: number,
  currentGradeXp: number,
  nextGradeXp?: number | null
): number {
  if (nextGradeXp === null || nextGradeXp === undefined) {
    return 100;
  }
  const tierSpan = nextGradeXp - currentGradeXp;
  if (tierSpan <= 0) {
    return 100;
  }
  const xpInTier = Math.max(0, currentXp - currentGradeXp);
  return Math.min(100, Number(((xpInTier / tierSpan) * 100).toFixed(2)));
}

export const GTFO_SQUADRONS: Record<string, SquadronAssignment> = {
  '507th FS': {
    code: '507th FS',
    name: '507th Fighter Squadron',
    nickname: 'Knights',
    role: 'SEAD / Strike / Multi-Role',
    primaryAirframe: 'F-16C Viper',
    radioCallsign: 'Dagger / Hammer / Spear',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/squadron-logos/pU9xtFLUuU8r5Ep840diEtdpkdoG6n7jm7bk4Ueb.png',
  },
  '449th TFS': {
    code: '449th TFS',
    name: '449th Tactical Fighter Squadron',
    nickname: 'Wolverines',
    role: 'Strike / Air Superiority',
    primaryAirframe: 'F/A-18C Hornet',
    radioCallsign: 'Logan',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/squadron-logos/rduOq2gNFu8PHfX7Ovgv2xArV2l2gZfZo0Gou33Z.png',
    rosterUrl: 'https://kb.globaltaskforceoverlord.org/docs/squadrons/449th',
  },
  '19th AAB': {
    code: '19th AAB',
    name: '19th Air Assault Brigade',
    nickname: 'Shake & Bake',
    role: 'Rotary & Air Mobility',
    primaryAirframe: 'CH-47F / AH-64D / C-130J',
    radioCallsign: 'Shake / Bake / Wonder / Hawg',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/squadron-logos/IKMfUTOd8385wO4YvJPKYXYHtdvpbaRqv1TSFahh.png',
    rosterUrl: 'https://kb.globaltaskforceoverlord.org/docs/squadrons/19th',
  },
  'VF-141': {
    code: 'VF-141',
    name: 'Strike Fighter Squadron 141',
    nickname: 'Ghostfighters',
    role: 'Naval Air Superiority',
    primaryAirframe: 'F-14A/B Tomcat',
    radioCallsign: 'Camelot / Gypsy / Black Knight',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/squadron-logos/qdM2p9W4HbhyZNGkE5bN4vYu7lZjnfbsAUxT982a.png',
    rosterUrl: 'https://kb.globaltaskforceoverlord.org/docs/squadrons/VF-141',
  },
  '777AGR': {
    code: '777AGR',
    name: 'Squadron 777',
    nickname: 'The Nutcrackers',
    role: 'Aggressor / OPFOR Wing',
    primaryAirframe: 'Multi-Airframe Aggressor',
    radioCallsign: 'Red Air',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/squadron-logos/nUOdVDMn8CjWQ7ufQeZcJlu8O0ejfThdKsJKwbyy.png',
  },
  '42nd HS': {
    code: '42nd HS',
    name: '42nd Holding Squadron',
    nickname: 'Training Wing',
    role: 'Check Flight & Indoctrination',
    primaryAirframe: 'All Training Airframes',
    radioCallsign: 'Overlord',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png',
  },
  '479th FIS': {
    code: '479th FIS',
    name: '479th Fighter Interceptor Squadron',
    nickname: 'The Battering Rams',
    role: 'Air Intercept & Air Superiority',
    primaryAirframe: 'F-4E Phantom II',
    radioCallsign: 'Rut / Horn / Scythe',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png',
  },
  '62nd TFS': {
    code: '62nd TFS',
    name: '62nd Tactical Fighter Squadron',
    nickname: 'Akula Squadron',
    role: 'Air Superiority',
    primaryAirframe: 'MiG-29A Fulcrum',
    radioCallsign: 'Mako / Tiger',
    emblemUrl: 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png',
  },
};

/**
 * In-memory cache of live squadrons returned from the REST API endpoint
 * (/api/v1/companion/squadrons). Takes highest precedence over static fallbacks.
 */
let liveSquadronsRegistry: any[] = [];

export function setLiveSquadronsRegistry(squadrons: any[]): void {
  if (Array.isArray(squadrons) && squadrons.length > 0) {
    liveSquadronsRegistry = squadrons;
  }
}

export function getLiveSquadronsRegistry(): any[] {
  return liveSquadronsRegistry;
}

const GRADE_ORDER: MemberGradeLevel[] = [
  'G0',
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
  'G7',
  'G8',
  'G9',
  'G10',
  'G11',
];

export function resolveSquadronAssignment(
  raw: unknown,
  liveEmblemUrl?: string | null
): SquadronAssignment | null {
  if (!raw) {
    if (liveEmblemUrl) {
      return {
        code: 'GTFO',
        name: 'Assigned Squadron',
        nickname: '',
        role: 'Active Billet',
        primaryAirframe: 'Multi-Role',
        radioCallsign: 'Overlord',
        emblemUrl: normalizePortalCdnUrl(
          liveEmblemUrl,
          'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
        ),
      };
    }
    return null;
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed.toUpperCase() === 'NONE' || trimmed.toUpperCase() === 'UNASSIGNED') {
      return null;
    }
    const lower = trimmed.toLowerCase();

    // 1. Check live REST API registry first
    if (liveSquadronsRegistry.length > 0) {
      const liveSq = liveSquadronsRegistry.find((s: any) => {
        const sName = String(s.name || '').toLowerCase();
        const sCode = String(s.code || s.abbreviation || '').toLowerCase();
        const sSlug = String(s.slug || '').toLowerCase();
        return (
          sName === lower ||
          sCode === lower ||
          sSlug === lower ||
          (lower.includes('449') && (sCode.includes('449') || sName.includes('449'))) ||
          (lower.includes('507') && (sCode.includes('507') || sName.includes('507'))) ||
          (lower.includes('141') && (sCode.includes('141') || sName.includes('141'))) ||
          (lower.includes('19th') && (sCode.includes('19th') || sName.includes('19th'))) ||
          (lower.includes('777') && (sCode.includes('777') || sName.includes('777')))
        );
      });

      if (liveSq) {
        return {
          code: liveSq.abbreviation || liveSq.code || trimmed,
          name: liveSq.name || trimmed,
          nickname: liveSq.nickname || '',
          role: liveSq.role || 'Multi-Role Squadron',
          primaryAirframe: liveSq.primaryAirframe || '',
          radioCallsign: Array.isArray(liveSq.callsigns)
            ? liveSq.callsigns
                .map((c: any) =>
                  typeof c === 'string'
                    ? c
                    : c && typeof c === 'object' && 'callsign' in c
                    ? String((c as Record<string, unknown>).callsign || '')
                    : ''
                )
                .filter(Boolean)
                .join(' / ')
            : '',
          emblemUrl: normalizePortalCdnUrl(
            liveEmblemUrl || liveSq.emblemUrl || liveSq.emblem_url,
            'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
          ),
        };
      }
    }

    // 2. Fall back to static dictionary
    for (const sq of Object.values(GTFO_SQUADRONS)) {
      if (
        sq.code.toLowerCase() === lower ||
        sq.name.toLowerCase() === lower ||
        sq.nickname.toLowerCase() === lower ||
        (lower.includes('449') && sq.code === '449th TFS') ||
        (lower.includes('507') && sq.code === '507th FS') ||
        (lower.includes('141') && sq.code === 'VF-141') ||
        (lower.includes('19th') && sq.code === '19th AAB') ||
        (lower.includes('777') && sq.code === '777AGR') ||
        (lower.includes('42nd') && sq.code === '42nd HS') ||
        (lower.includes('479') && sq.code === '479th FIS') ||
        (lower.includes('62nd') && sq.code === '62nd TFS')
      ) {
        return {
          ...sq,
          emblemUrl: normalizePortalCdnUrl(liveEmblemUrl || sq.emblemUrl, sq.emblemUrl),
        };
      }
    }

    return {
      code: trimmed,
      name: trimmed,
      nickname: 'GTFO Squadron',
      role: 'Aviator',
      primaryAirframe: 'Multi-Role',
      radioCallsign: 'Overlord',
      emblemUrl: normalizePortalCdnUrl(
        liveEmblemUrl,
        'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
      ),
    };
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const nameOrCode = String(obj.name || obj.code || obj.abbreviation || '').trim();
    const emblemCandidate = String(
      liveEmblemUrl ||
        obj.emblemUrl ||
        obj.emblem_url ||
        obj.squadronEmblemUrl ||
        obj.squadron_emblem_url ||
        obj.logoUrl ||
        obj.logo_url ||
        obj.imageUrl ||
        obj.image_url ||
        obj.image_path ||
        ''
    );
    const matched = nameOrCode ? resolveSquadronAssignment(nameOrCode, emblemCandidate) : null;

    let callsignStr = '';
    if (typeof obj.radioCallsign === 'string') {
      callsignStr = obj.radioCallsign;
    } else if (Array.isArray(obj.callsigns) && obj.callsigns.length > 0) {
      callsignStr = obj.callsigns
        .map((c) =>
          typeof c === 'string'
            ? c
            : c && typeof c === 'object' && 'callsign' in c
            ? String((c as Record<string, unknown>).callsign || '')
            : ''
        )
        .filter(Boolean)
        .join(' / ');
    }

    let airframeStr = '';
    if (typeof obj.primaryAirframe === 'string') {
      airframeStr = obj.primaryAirframe;
    } else if (Array.isArray(obj.airframes) && obj.airframes.length > 0) {
      airframeStr = obj.airframes
        .map((a) =>
          typeof a === 'string'
            ? a
            : a && typeof a === 'object' && 'name' in a
            ? String((a as Record<string, unknown>).name || '')
            : ''
        )
        .filter(Boolean)
        .join(' / ');
    }

    return {
      code: String(obj.abbreviation || obj.code || matched?.code || nameOrCode || 'GTFO'),
      name: String(obj.name || matched?.name || nameOrCode || 'Assigned Squadron'),
      nickname: String(obj.nickname || matched?.nickname || ''),
      role: String(obj.role || obj.position || matched?.role || 'Active Billet'),
      primaryAirframe: airframeStr || matched?.primaryAirframe || '',
      radioCallsign: callsignStr || matched?.radioCallsign || '',
      emblemUrl: normalizePortalCdnUrl(
        obj.logoUrl || obj.emblemUrl || obj.imageUrl || obj.image_path,
        matched?.emblemUrl || 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png'
      ),
      rosterUrl: obj.rosterUrl ? String(obj.rosterUrl) : matched?.rosterUrl,
    };
  }

  return null;
}

function computeTimeServedFromDate(isoDate?: string | null): {
  months: number;
  label: string;
  formattedDate: string;
} {
  if (!isoDate) {
    return { months: 0, label: '—', formattedDate: 'Active Roster' };
  }
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) {
    return { months: 0, label: '—', formattedDate: String(isoDate).slice(0, 10) };
  }

  const formattedDate = parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const now = new Date();
  const diffMs = Math.max(0, now.getTime() - parsed.getTime());
  const totalDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const totalMonths = Math.max(
    0,
    (now.getFullYear() - parsed.getFullYear()) * 12 + (now.getMonth() - parsed.getMonth())
  );

  if (totalMonths < 1) {
    return {
      months: 0,
      label: `${Math.max(1, totalDays)}d`,
      formattedDate,
    };
  }
  if (totalMonths >= 12) {
    const yrs = Math.floor(totalMonths / 12);
    const remMo = totalMonths % 12;
    return {
      months: totalMonths,
      label: remMo > 0 ? `${yrs}y ${remMo}m` : `${yrs} yr${yrs > 1 ? 's' : ''}`,
      formattedDate,
    };
  }
  return {
    months: totalMonths,
    label: `${totalMonths} mo`,
    formattedDate,
  };
}

export function normalizePortalCdnUrl(rawUrl: unknown, fallbackUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallbackUrl;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.includes('kb.globaltaskforceoverlord.org/assets/')) {
    return fallbackUrl;
  }
  // Convert any legacy local storage URLs into official CDN URLs
  if (trimmed.startsWith('https://members.globaltaskforceoverlord.org/storage/')) {
    return trimmed.replace(
      'https://members.globaltaskforceoverlord.org/storage/',
      'https://cdn.globaltaskforceoverlord.org/'
    );
  }
  // Discord CDN and other absolute HTTPS URLs
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  // Relative storage paths resolve directly to Cloudflare R2 / CDN
  return `https://cdn.globaltaskforceoverlord.org/${trimmed.replace(
    /^\/?(storage\/)?/,
    ''
  )}`;
}

export function normalizeMemberPortalProfile(
  raw: Record<string, unknown>,
  session: DiscordUserSession | null,
  effectiveTier: UserTier
): MemberPortalProfile {
  const rawGp = raw.gradeProgression ?? raw.grade_progression;
  const gp =
    rawGp && typeof rawGp === 'object'
      ? (rawGp as Record<string, unknown>)
      : null;

  const rawGradeStr = String(gp?.currentGrade || raw.grade || raw.rank || 'G1')
    .toUpperCase()
    .trim();
  const matchedGrade: MemberGradeLevel = (
    GRADE_ORDER.includes(rawGradeStr as MemberGradeLevel)
      ? rawGradeStr
      : GRADE_ORDER.find((g) => GTFO_GRADE_META[g].title.toUpperCase().startsWith(rawGradeStr)) ||
        'G1'
  ) as MemberGradeLevel;

  const gradeMeta = GTFO_GRADE_META[matchedGrade] || GTFO_GRADE_META.G1;
  const currentIdx = GRADE_ORDER.indexOf(matchedGrade);

  const isMaxGrade = Boolean(gp?.isMaxGrade);
  const rawNextGradeStr = String(
    gp?.nextGrade || (typeof raw.nextGrade === 'string' ? raw.nextGrade : '') || ''
  )
    .toUpperCase()
    .trim();

  const nextGradeKey: MemberGradeLevel | undefined = isMaxGrade
    ? undefined
    : GRADE_ORDER.includes(rawNextGradeStr as MemberGradeLevel)
    ? (rawNextGradeStr as MemberGradeLevel)
    : currentIdx >= 0 && currentIdx < GRADE_ORDER.length - 1
    ? GRADE_ORDER[currentIdx + 1]
    : undefined;

  const enlistedRaw = (raw.enlistmentDate ||
    raw.enlistment_date ||
    raw.joinedDate ||
    raw.joined_date ||
    raw.enlistedAt ||
    raw.enlisted_at ||
    raw.joinedAt ||
    raw.joined_at ||
    null) as string | null;
  const timeInfo = computeTimeServedFromDate(enlistedRaw);

  const explicitTimeServed = (raw.timeServed ||
    raw.time_served ||
    raw.timeServedLabel ||
    raw.time_served_label ||
    null) as string | null;

  const rawTier = String(
    raw.rosterTier || raw.roster_tier || (effectiveTier === 'core' ? 'CORE' : 'Community')
  );
  const rosterTier: 'CORE' | 'Community' =
    rawTier.toUpperCase() === 'CORE' ? 'CORE' : 'Community';

  const xp =
    typeof gp?.currentXp === 'number'
      ? gp.currentXp
      : typeof raw.xp === 'number'
      ? raw.xp
      : Number(raw.xp) || gradeMeta.xpRequired;

  const currentGradeXpRequired =
    typeof gp?.currentGradeXp === 'number' ? gp.currentGradeXp : gradeMeta.xpRequired;

  const nextGradeXpRequired = nextGradeKey
    ? typeof gp?.nextGradeXp === 'number'
      ? gp.nextGradeXp
      : typeof raw.requiredXp === 'number'
      ? raw.requiredXp
      : GTFO_GRADE_META[nextGradeKey].xpRequired
    : undefined;

  const remainingXp =
    typeof gp?.remainingXp === 'number'
      ? gp.remainingXp
      : typeof raw.remainingXp === 'number'
      ? raw.remainingXp
      : nextGradeXpRequired
      ? Math.max(0, nextGradeXpRequired - xp)
      : 0;

  const rawTierPercentage = gp?.tierPercentage ?? gp?.tier_percentage;
  const tierPercentage =
    typeof rawTierPercentage === 'number' && Number.isFinite(rawTierPercentage)
      ? Math.min(100, Math.max(0, rawTierPercentage))
      : computeGradeTierPercentage(xp, currentGradeXpRequired, nextGradeXpRequired);

  const liveEmblem =
    (typeof raw.squadronEmblemUrl === 'string' && raw.squadronEmblemUrl) ||
    (typeof raw.squadron_emblem_url === 'string' && raw.squadron_emblem_url) ||
    (typeof raw.squadronLogoUrl === 'string' && raw.squadronLogoUrl) ||
    (typeof raw.squadron_logo_url === 'string' && raw.squadron_logo_url) ||
    (typeof raw.squadronLogo === 'string' && raw.squadronLogo) ||
    (typeof raw.squadron_logo === 'string' && raw.squadron_logo) ||
    (typeof raw.squadronImageUrl === 'string' && raw.squadronImageUrl) ||
    (typeof raw.squadron_image_url === 'string' && raw.squadron_image_url) ||
    undefined;

  const primarySq = resolveSquadronAssignment(
    raw.squadron ?? raw.squadronAssignment ?? raw.squadron_assignment,
    liveEmblem
  );
  if (primarySq && liveEmblem) {
    primarySq.emblemUrl = normalizePortalCdnUrl(liveEmblem, primarySq.emblemUrl);
  }
  const secondarySq = resolveSquadronAssignment(raw.secondarySquadronAssignment);

  const gradeIconUrl = normalizePortalCdnUrl(
    gp?.currentInsigniaUrl ||
      gp?.current_insignia_url ||
      raw.insigniaUrl ||
      raw.insignia_url ||
      raw.gradeIconUrl ||
      raw.grade_icon_url,
    gradeMeta.iconUrl
  );

  const nextInsigniaUrl = nextGradeKey
    ? normalizePortalCdnUrl(
        gp?.nextInsigniaUrl ||
          gp?.next_insignia_url ||
          raw.nextInsigniaUrl ||
          raw.next_insignia_url,
        GTFO_GRADE_META[nextGradeKey].iconUrl
      )
    : undefined;

  const rawCompanionPrefs = raw.companionPreferences ?? raw.companion_preferences;
  const rawHomeLayout =
    raw.homeLayout ??
    raw.home_layout ??
    (raw.companionPreferences as Record<string, unknown> | undefined)?.homeLayout ??
    (raw.companion_preferences as Record<string, unknown> | undefined)?.home_layout;

  return {
    discordId: String(session?.id || raw.discordId || raw.discord_id || ''),
    callsign: String(
      raw.callsign || raw.name || session?.globalName || session?.username || 'Aviator'
    ),
    avatarUrl:
      typeof raw.avatar === 'string' && raw.avatar.trim() !== ''
        ? normalizePortalCdnUrl(raw.avatar, '') || session?.avatarUrl || null
        : session?.avatarUrl || null,
    dcsUcid: raw.dcsUcid || raw.dcs_ucid ? String(raw.dcsUcid || raw.dcs_ucid) : null,
    flightIdentifier:
      raw.flightIdentifier || raw.flight_identifier
        ? String(raw.flightIdentifier || raw.flight_identifier)
        : null,
    rosterTier,
    grade: matchedGrade,
    gradeTitle: String(
      gp?.currentGradeName || raw.gradeName || raw.grade_name || raw.rank || gradeMeta.title
    ),
    gradeIconUrl,
    xp,
    currentGradeXpRequired,
    remainingXp,
    gradePercentage: tierPercentage,
    tierPercentage,
    timeServedMonths:
      typeof raw.timeServedMonths === 'number'
        ? raw.timeServedMonths
        : typeof raw.time_served_months === 'number'
        ? raw.time_served_months
        : timeInfo.months,
    timeServedLabel: explicitTimeServed || timeInfo.label,
    joinedAt: timeInfo.formattedDate,
    nextGrade:
      nextGradeKey && nextGradeXpRequired !== undefined
        ? {
            grade: nextGradeKey,
            title: String(gp?.nextGradeName || GTFO_GRADE_META[nextGradeKey].title),
            xpRequired: nextGradeXpRequired,
            monthsRequired: GTFO_GRADE_META[nextGradeKey].monthsRequired,
            insigniaUrl: nextInsigniaUrl,
          }
        : undefined,
    adminPosition:
      (raw.adminPosition || raw.admin_position || null) as string | null,
    adminPositions: Array.isArray(raw.adminPositions)
      ? (raw.adminPositions as string[])
      : Array.isArray(raw.admin_positions)
      ? (raw.admin_positions as string[])
      : Array.isArray(raw.administrativePositions)
      ? (raw.administrativePositions as string[])
      : Array.isArray(raw.administrative_positions)
      ? (raw.administrative_positions as string[])
      : raw.adminPosition
      ? [String(raw.adminPosition)]
      : [],
    adminPositionDetails: Array.isArray(raw.adminPositionDetails ?? raw.admin_position_details)
      ? ((raw.adminPositionDetails ?? raw.admin_position_details) as any[]).map((d: any) => ({
          id: Number(d.id || 0),
          name: String(d.name || ''),
          slug: String(d.slug || ''),
          discordRole: d.discordRole || d.discord_role,
        }))
      : [],
    isCouncilMember: Boolean(raw.isCouncilMember ?? raw.is_council_member ?? false),
    isSquadronLeader: Boolean(raw.isSquadronLeader ?? raw.is_squadron_leader ?? false),
    isSpecialist: Boolean(
      raw.isSpecialist ??
        raw.is_specialist ??
        (raw.permissions as Record<string, unknown> | undefined)?.is_specialist ??
        false
    ),
    position: String(raw.position || (rosterTier === 'CORE' ? 'Aviator' : 'Member')),
    checkFlightCompleted: matchedGrade !== 'G0',
    squadronAssignment: primarySq,
    secondarySquadronAssignment: secondarySq,
    qualifiedAirframes: Array.isArray(raw.qualifiedAirframes ?? raw.qualified_airframes)
      ? ((raw.qualifiedAirframes ?? raw.qualified_airframes) as any[]).map((item: any, idx: number) => {
          if (typeof item === 'string') {
            return {
              id: idx + 1,
              name: item,
              abbreviation: item.toLowerCase().replace(/[^a-z0-9]/g, ''),
              dcsEntity: item,
              imageUrl: null,
              isPrimary: idx === 0,
              isPilot: true,
              isCrew: false,
              isInstructor: false,
              role: 'pilot',
              roleLabel: 'Pilot',
              status: 'qualified',
            };
          }
          const parsedStatus = String(item.status || 'qualified');
          const isInTraining = parsedStatus.toLowerCase() === 'in_training';
          return {
            id: Number(item.id || idx + 1),
            name: String(item.name || item.airframe || 'Airframe'),
            abbreviation: String(item.abbreviation || item.airframe_abbreviation || ''),
            dcsEntity: String(item.dcsEntity || item.dcs_entity || ''),
            imageUrl: normalizePortalCdnUrl(item.imageUrl || item.image_url, '') || null,
            isPrimary: Boolean(item.isPrimary ?? item.is_primary ?? false),
            isPilot: isInTraining
              ? Boolean(item.isPilot ?? item.is_pilot ?? false)
              : Boolean(item.isPilot ?? item.is_pilot ?? true),
            isCrew: Boolean(item.isCrew ?? item.is_crew ?? false),
            isInstructor: Boolean(item.isInstructor ?? item.is_instructor ?? false),
            role: String(item.role || (isInTraining ? 'student' : 'pilot')),
            roleLabel: String(
              item.roleLabel || item.role_label || (isInTraining ? 'In Training' : 'Pilot')
            ),
            status: parsedStatus,
            discordRole: item.discordRole || item.discord_role,
            squadron: item.squadron ? String(item.squadron) : undefined,
          };
        })
      : [],
    certificates: Array.isArray(raw.certificates)
      ? raw.certificates.map((cert: any, idx: number) =>
          normalizeMemberCertificate((cert || {}) as Record<string, unknown>, idx)
        )
      : [],
    awards: Array.isArray(raw.awards)
      ? raw.awards.map((aw: any, idx: number) => ({
          id: Number(aw.id || idx + 1),
          name: String(aw.name || 'Award'),
          category: String(aw.category || 'General'),
          description: String(aw.description || ''),
          citation: aw.citation || null,
          requirements: Array.isArray(aw.requirements)
            ? aw.requirements.map((r: any) => ({
                requirement: String(r.requirement || ''),
              }))
            : [],
          xpValue: Number(aw.xpValue || aw.xp_value || 0),
          issuedAt: String(aw.issuedAt || aw.issued_at || ''),
          issuedBy: aw.issuedBy || aw.issued_by,
          ribbonUrl: aw.ribbonUrl || aw.ribbon_url || null,
          medalUrl: aw.medalUrl || aw.medal_url || null,
          issueCount: Number(aw.issueCount || aw.issue_count || 1),
          numeralAlignment: aw.numeralAlignment || aw.numeral_alignment,
          numeralType: aw.numeralType || aw.numeral_type,
          numeralUrl: aw.numeralUrl || aw.numeral_url || null,
          issuances: Array.isArray(aw.issuances)
            ? aw.issuances.map((iss: any, iIdx: number) => ({
                id: Number(iss.id || iIdx + 1),
                issuedAt: String(iss.issuedAt || iss.issued_at || ''),
                issuedBy: iss.issuedBy || iss.issued_by,
                citation: iss.citation || null,
              }))
            : [],
        }))
      : [],
    awardsCount:
      typeof raw.awardsCount === 'number'
        ? raw.awardsCount
        : Array.isArray(raw.awards)
        ? raw.awards.length
        : 0,
    ribbonRackBadges: Array.isArray(raw.ribbonRackBadges ?? raw.ribbon_rack_badges)
      ? ((raw.ribbonRackBadges ?? raw.ribbon_rack_badges) as any[])
          .map((b: any) => ({
            id: Number(b.id || 0),
            code: String(b.code || ''),
            name: String(b.name || ''),
            badgeUrl: normalizePortalCdnUrl(b.badgeUrl || b.badge_url, ''),
            variant: (b.variant === 'co' || b.variant === 'xo' || b.variant === 'instructor'
              ? b.variant
              : 'standard') as 'standard' | 'instructor' | 'xo' | 'co',
            location: (b.location === 'bottom' || b.location === 'below' ? b.location : 'above') as
              | 'above'
              | 'below'
              | 'bottom',
            alignment: (b.alignment === 'left' || b.alignment === 'right' ? b.alignment : 'center') as
              | 'left'
              | 'center'
              | 'right',
            precedence: Number(b.precedence ?? 0),
            kind: (b.kind === 'support' || b.kind === 'service' || b.kind === 'special'
              ? b.kind
              : 'flight') as 'flight' | 'support' | 'service' | 'special',
            category: b.category ? String(b.category) : null,
            supportSpecialty: b.supportSpecialty || b.support_specialty || null,
            airframe: b.airframe ? String(b.airframe) : null,
            issuedAt: b.issuedAt || b.issued_at || null,
          }))
          .filter((b) => Boolean(b.badgeUrl))
      : [],
    ribbonRackUrl:
      raw.ribbonRackUrl || raw.ribbon_rack_url
        ? normalizePortalCdnUrl(String(raw.ribbonRackUrl || raw.ribbon_rack_url), '')
        : null,
    serviceRecords: Array.isArray(raw.serviceRecords ?? raw.service_records)
      ? ((raw.serviceRecords ?? raw.service_records) as any[]).map((sr: any, idx: number) => ({
          id: Number(sr.id || idx + 1),
          type: String(sr.type || 'note'),
          typeLabel: String(sr.typeLabel || sr.type_label || sr.type || 'Note'),
          color: String(sr.color || 'gray'),
          details: String(sr.details || ''),
          isAugmentee: Boolean(sr.isAugmentee ?? sr.is_augmentee ?? false),
          createdAt: sr.createdAt || sr.created_at || null,
        }))
      : [],
    serviceRecordStats: (() => {
      const rawStats = (raw.serviceRecordStats ?? raw.service_record_stats) as Record<string, any> | undefined;
      const recordsArr = Array.isArray(raw.serviceRecords ?? raw.service_records)
        ? ((raw.serviceRecords ?? raw.service_records) as any[])
        : [];
      if (!rawStats || typeof rawStats !== 'object') {
        return {
          totalRsvps: 0,
          attended: 0,
          absent: 0,
          pending: 0,
          rate: null,
          rateFormatted: 'N/A',
          totalEntries: recordsArr.length,
        };
      }
      return {
        totalRsvps: Number(rawStats.totalRsvps ?? rawStats.total_rsvps ?? 0),
        attended: Number(rawStats.attended ?? 0),
        absent: Number(rawStats.absent ?? 0),
        pending: Number(rawStats.pending ?? 0),
        rate: typeof rawStats.rate === 'number' ? rawStats.rate : null,
        rateFormatted: String(rawStats.rateFormatted ?? rawStats.rate_formatted ?? 'N/A'),
        totalEntries: Number(rawStats.totalEntries ?? rawStats.total_entries ?? recordsArr.length),
      };
    })(),
    bravoZulu: Array.isArray(raw.bravoZulu ?? raw.bravo_zulu)
      ? ((raw.bravoZulu ?? raw.bravo_zulu) as any[])
      : [],
    evaluationReports: Array.isArray(raw.evaluationReports ?? raw.evaluation_reports)
      ? ((raw.evaluationReports ?? raw.evaluation_reports) as any[])
      : [],
    flightHoursLogged: typeof raw.flightHoursLogged === 'number' ? raw.flightHoursLogged : 0,
    homeLayout: normalizeHomeLayout(rawHomeLayout),
    walkthroughState: extractWalkthroughStateFromPreferences(rawCompanionPrefs),
    permissions: normalizeCompanionPermissions(raw.permissions, rosterTier === 'CORE' ? 'core' : 'community', {
      isCouncil: Boolean(raw.isCouncilMember ?? raw.is_council_member ?? false),
      isSquadronLeader: Boolean(raw.isSquadronLeader ?? raw.is_squadron_leader ?? false),
      isSpecialist: Boolean(raw.isSpecialist ?? raw.is_specialist ?? false),
    }),
    portalSyncSource: 'portal_api',
    lastPortalSyncAt: new Date().toISOString(),
  };
}

export function buildFallbackMemberProfile(
  session: DiscordUserSession | null,
  effectiveTier: UserTier
): MemberPortalProfile {
  const isCore = effectiveTier === 'core';
  const gradeKey: MemberGradeLevel = 'G0';
  const gradeMeta = GTFO_GRADE_META[gradeKey];

  return {
    discordId: session?.id || '',
    callsign: session?.globalName || session?.username || 'Authenticating...',
    avatarUrl: session?.avatarUrl || null,
    dcsUcid: null,
    flightIdentifier: null,
    rosterTier: isCore ? 'CORE' : 'Community',
    grade: gradeKey,
    gradeTitle: 'Syncing Dossier...',
    gradeIconUrl: gradeMeta.iconUrl,
    xp: 0,
    currentGradeXpRequired: 0,
    timeServedMonths: 0,
    timeServedLabel: '—',
    joinedAt: '—',
    adminPosition: null,
    adminPositions: [],
    adminPositionDetails: [],
    isCouncilMember: false,
    isSquadronLeader: false,
    isSpecialist: false,
    nextGrade: {
      grade: 'G1',
      xpRequired: GTFO_GRADE_META.G1.xpRequired,
      monthsRequired: GTFO_GRADE_META.G1.monthsRequired,
    },
    position: isCore ? 'Aviator' : 'Member',
    checkFlightCompleted: false,
    squadronAssignment: null,
    secondarySquadronAssignment: null,
    qualifiedAirframes: [],
    certificates: [],
    awards: [],
    awardsCount: 0,
    ribbonRackBadges: [],
    ribbonRackUrl: null,
    serviceRecords: [],
    serviceRecordStats: {
      totalRsvps: 0,
      attended: 0,
      absent: 0,
      pending: 0,
      rate: null,
      rateFormatted: 'N/A',
      totalEntries: 0,
    },
    bravoZulu: [],
    evaluationReports: [],
    flightHoursLogged: 0,
    permissions: buildDefaultCompanionPermissions(effectiveTier),
    portalSyncSource: 'discord_fallback',
    lastPortalSyncAt: new Date().toISOString(),
  };
}

export function buildDefaultCompanionPermissions(
  effectiveTier: UserTier,
  flags?: { isCouncil?: boolean; isSquadronLeader?: boolean; isSpecialist?: boolean }
): CompanionPermissions {
  const isCore = effectiveTier === 'core';
  const isCouncil = Boolean(flags?.isCouncil);
  const isSquadronLeader = Boolean(flags?.isSquadronLeader);
  const isSpecialist = Boolean(flags?.isSpecialist);

  return {
    roles: [isCore ? 'member' : 'guest'],
    is_super_admin: false,
    is_council: isCouncil,
    is_strict_council: isCouncil,
    is_squadron_leader: isSquadronLeader,
    is_squadron_leadership: isSquadronLeader,
    is_instructor: isSpecialist,
    is_specialist: isSpecialist,
    is_core: isCore,
    views: {
      news: true,
      servers: true,
      calendar: true,
      squadrons: true,
      squadron_manage: isCouncil || isSquadronLeader,
      roster: true,
      elections: true,
      transfer_requests: true,
      campaigns: true,
      campaign_map: true,
      atc: true,
      airbase_operations: isCouncil,
      qualifications: true,
      training_maps: true,
      training_missions: true,
      instructor_zone: isCouncil || isSquadronLeader || isSpecialist,
      statistics: true,
      statistics_lso: true,
      statistics_rso: true,
      assets: true,
      core_assets: isCore,
      hero_images: isCouncil,
      awards_manage: isCouncil,
      admin_campaign_assets: false,
      admin_airframes: false,
      admin_ranks: false,
      admin_rack_badges: false,
      admin_dcs_servers: false,
      admin_notification_templates: false,
      admin_companion_assets: false,
      admin_squadrons: false,
      admin_adoption: false,
      admin_roles: false,
      admin_discord_sync: false,
      admin_year_in_review: false,
    },
    crud: {
      announcements: {
        canView: true,
        canViewDrafts: isCouncil,
        canCreate: isCouncil,
        canUpdate: isCouncil,
        canDelete: isCouncil,
        canPublish: isCouncil,
        canManage: isCouncil,
      },
      elections: {
        can_view: true,
        can_create: isCouncil,
        can_update: isCouncil,
        can_manage_nominations: isCouncil,
        can_manage_phases: isCouncil,
        can_manage_elections: isCouncil,
      },
      training_sorties: {
        can_create: false,
        can_edit: false,
        can_delete: false,
        can_complete: false,
        can_rsvp: isCore,
        can_manage_callsigns: false,
      },
      calendar: {
        can_complete_campaign_sortie: false,
        can_rsvp_campaign_blufor: isCore,
        can_rsvp_campaign_opfor: false,
        can_manage_callsigns: false,
        can_create_event: isCouncil || isSquadronLeader,
        can_manage_events: isCouncil || isSquadronLeader,
        can_manage_event_attendance: isCouncil || isSquadronLeader,
        allowed_event_categories:
          isCouncil || isSquadronLeader
            ? ['meeting', 'community', 'administrative', 'briefing']
            : [],
      },
      flight_plans: {
        can_create: isCore,
        can_manage_any: isCouncil,
        can_manage_both_coalitions: isCouncil,
      },
      campaign_map: {
        can_manage_threats: isCouncil,
        can_manage_support_assets: isCouncil,
        can_create_tactical_markings: isCore,
        can_manage_campaign_tactical_markings: isCouncil,
        can_manage_mission_tactical_markings: isCouncil,
        can_manage_sortie_tactical_markings: isCouncil,
        can_manage_shared_tactical_markings: isCouncil,
        can_view_isr: isCore,
        can_request_isr: false,
        can_markup_isr: false,
        can_manage_isr: false,
        can_edit_mission_aor: isCouncil,
        can_manage_procedures: isCouncil,
        can_refresh_warehouse: false,
      },
      statistics: {
        can_manage_lso: false,
        can_manage_rso: false,
      },
      roster: {
        can_manage_member: false,
        can_update_user: false,
        can_assign_squadron: false,
        can_dismiss_squadron: false,
        can_override_squadron_qualification: false,
        can_view_applicants: false,
        can_process_applicants: false,
      },
      hero_images: {
        can_submit: effectiveTier === 'community' || effectiveTier === 'core',
        can_manage: isCouncil,
        can_approve: isCouncil,
        can_update: isCouncil,
        can_delete: isCouncil,
      },
      awards: {
        can_view: isCouncil,
        can_create: isCouncil,
        can_update: isCouncil,
        can_delete: isCouncil,
        can_reorder: isCouncil,
        can_manage: isCouncil,
      },
      qualifications: {
        can_create: isCouncil,
        can_update: isCouncil,
        can_delete: isCouncil,
        can_manage: isCouncil,
      },
      missions: {
        can_create: isCouncil,
        can_update: isCouncil,
        can_delete: isCouncil,
        can_manage: isCouncil,
      },
      airbase_procedures: {
        can_view: isCouncil,
        can_create: isCouncil,
        can_update: isCouncil,
        can_delete: isCouncil,
        can_manage: isCouncil,
      },
      intel_reports: {
        can_create: isCore || isCouncil,
        can_manage_any: isCouncil,
      },
      super_admin: {
        can_manage_campaign_assets: false,
        can_manage_airframes: false,
        can_manage_ranks: false,
        can_manage_dcs_servers: false,
        can_manage_notification_templates: false,
        can_manage_squadrons: false,
        can_view_adoption: false,
        can_manage_roles: false,
        can_manage_discord_sync: false,
      },
      squadrons: {
        can_view_management: isCouncil || isSquadronLeader,
        can_manage_leadership: isCouncil || isSquadronLeader,
        can_manage_admin: false,
        can_assign_all_positions: isCouncil,
        can_manage_roster_membership: false,
        managed_squadron_ids: [],
      },
      transfer_requests: {
        can_submit: effectiveTier !== 'guest',
        can_approve_departing: isCouncil || isSquadronLeader,
        can_approve_incoming: isCouncil || isSquadronLeader,
        can_process: isCouncil,
        can_reject: isCouncil,
        can_view_queue: isCouncil || isSquadronLeader,
        can_view_all: isCouncil,
      },
      member_notes: {
        can_view_admin_notes: isCouncil,
        can_view_leadership_notes: isCouncil || isSquadronLeader,
        can_view_instructor_notes: isCouncil || isSquadronLeader || isSpecialist,
        can_create_admin_note: isCouncil,
        can_create_leadership_note: isCouncil || isSquadronLeader,
        can_create_instructor_note: isCouncil || isSquadronLeader || isSpecialist,
        can_nominate_kudos: effectiveTier !== 'guest',
        can_create_direct_kudos: isCouncil || isSquadronLeader || isSpecialist,
        can_review_kudos_queue: isCouncil,
        can_veto: isCouncil,
        can_restore: isCouncil,
        can_view_audit: isCouncil,
      },
    },
  };
}

export function normalizeCompanionPermissions(
  rawPermissions: unknown,
  fallbackTier: UserTier,
  flags?: { isCouncil?: boolean; isSquadronLeader?: boolean; isSpecialist?: boolean }
): CompanionPermissions {
  const defaults = buildDefaultCompanionPermissions(fallbackTier, flags);
  if (!rawPermissions || typeof rawPermissions !== 'object') {
    return defaults;
  }

  const raw = rawPermissions as Record<string, any>;
  const rawViews = (raw.views && typeof raw.views === 'object' ? raw.views : {}) as Record<string, unknown>;
  const views = { ...defaults.views };
  (Object.keys(defaults.views) as CompanionSectionKey[]).forEach((key) => {
    if (typeof rawViews[key] === 'boolean') {
      views[key] = rawViews[key] as boolean;
    }
  });

  const rawCrud = (raw.crud && typeof raw.crud === 'object' ? raw.crud : {}) as Record<string, any>;
  const mergeBoolGroup = <T extends Record<string, any>>(base: T, incoming: unknown): T => {
    if (!incoming || typeof incoming !== 'object') {
      return base;
    }
    const next = { ...base };
    const inc = incoming as Record<string, unknown>;
    Object.keys(base).forEach((k) => {
      if (typeof inc[k] === 'boolean') {
        (next as Record<string, unknown>)[k] = inc[k];
      }
    });
    return next;
  };

    const rawSquadrons = (rawCrud.squadrons && typeof rawCrud.squadrons === 'object'
      ? rawCrud.squadrons
      : {}) as Record<string, unknown>;
    const mergedSquadrons = mergeBoolGroup(defaults.crud.squadrons!, rawSquadrons);
    mergedSquadrons.managed_squadron_ids = Array.isArray(rawSquadrons.managed_squadron_ids)
      ? rawSquadrons.managed_squadron_ids.map((id) => Number(id)).filter((id) => Number.isFinite(id) && id > 0)
      : defaults.crud.squadrons!.managed_squadron_ids;

    return {
    roles: Array.isArray(raw.roles) ? raw.roles.map(String) : defaults.roles,
    is_super_admin: typeof raw.is_super_admin === 'boolean' ? raw.is_super_admin : defaults.is_super_admin,
    is_council: typeof raw.is_council === 'boolean' ? raw.is_council : defaults.is_council,
    is_strict_council:
      typeof raw.is_strict_council === 'boolean' ? raw.is_strict_council : defaults.is_strict_council,
    is_squadron_leader:
      typeof raw.is_squadron_leader === 'boolean' ? raw.is_squadron_leader : defaults.is_squadron_leader,
    is_squadron_leadership:
      typeof raw.is_squadron_leadership === 'boolean'
        ? raw.is_squadron_leadership
        : defaults.is_squadron_leadership,
    is_instructor:
      typeof raw.is_instructor === 'boolean' ? raw.is_instructor : defaults.is_instructor,
    is_specialist:
      typeof raw.is_specialist === 'boolean' ? raw.is_specialist : defaults.is_specialist,
    is_core: typeof raw.is_core === 'boolean' ? raw.is_core : defaults.is_core,
    views,
    crud: {
      announcements: mergeBoolGroup(defaults.crud.announcements, rawCrud.announcements),
      elections: mergeBoolGroup(defaults.crud.elections, rawCrud.elections),
      training_sorties: mergeBoolGroup(defaults.crud.training_sorties, rawCrud.training_sorties),
      calendar: {
        ...mergeBoolGroup(defaults.crud.calendar, rawCrud.calendar),
        ...(Array.isArray(rawCrud.calendar?.allowed_event_categories)
          ? {
              allowed_event_categories: rawCrud.calendar.allowed_event_categories.filter(
                (c: unknown): c is CalendarEventCategory => typeof c === 'string'
              ),
            }
          : {}),
      },
      flight_plans: mergeBoolGroup(defaults.crud.flight_plans, rawCrud.flight_plans),
      campaign_map: mergeBoolGroup(defaults.crud.campaign_map, rawCrud.campaign_map),
      statistics: mergeBoolGroup(defaults.crud.statistics, rawCrud.statistics),
      roster: mergeBoolGroup(defaults.crud.roster, rawCrud.roster),
      hero_images: mergeBoolGroup(defaults.crud.hero_images, rawCrud.hero_images),
      awards: mergeBoolGroup(defaults.crud.awards, rawCrud.awards),
      super_admin: mergeBoolGroup(defaults.crud.super_admin!, rawCrud.super_admin),
      squadrons: mergedSquadrons,
      transfer_requests: mergeBoolGroup(
        defaults.crud.transfer_requests,
        rawCrud.transfer_requests
      ),
      member_notes: mergeBoolGroup(
        defaults.crud.member_notes!,
        rawCrud.member_notes
      ),
      ...(rawCrud.qualifications
        ? {
            qualifications: mergeBoolGroup(
              defaults.crud.qualifications || {
                can_create: false,
                can_update: false,
                can_delete: false,
                can_manage: false,
              },
              rawCrud.qualifications
            ),
          }
        : {}),
      ...(rawCrud.missions
        ? {
            missions: mergeBoolGroup(
              defaults.crud.missions || {
                can_create: false,
                can_update: false,
                can_delete: false,
                can_manage: false,
              },
              rawCrud.missions
            ),
          }
        : {}),
      ...(rawCrud.intel_reports
        ? {
            intel_reports: mergeBoolGroup(
              defaults.crud.intel_reports || {
                can_create: false,
                can_manage_any: false,
              },
              rawCrud.intel_reports
            ),
          }
        : {}),
    },
  };
}

function escapeLuaString(value: unknown): string {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/\0/g, '');
}

export function formatRoutePresetToLuaSnippet(
  preset: AtcFlightPlanPackage['routePreset']
): string {
  const safePresetName = escapeLuaString(preset.presetName);
  const wpBlocks = preset.waypoints
    .map((wp, idx) => {
      const luaIdx = idx + 1;
      const altMeters = Math.round(wp.altFeet * 0.3048);
      const speedMps = Number((wp.speedKnots * 0.514444).toFixed(2));
      const xCoord = wp.x ?? Math.round(wp.lat * 10000);
      const yCoord = wp.y ?? Math.round(wp.lon * 10000);
      return [
        `        [${luaIdx}] = `,
        `        {`,
        `            ["alt"] = ${altMeters},`,
        `            ["alt_type"] = "BARO",`,
        `            ["name"] = "${escapeLuaString(wp.name)}",`,
        `            ["speed"] = ${speedMps},`,
        `            ["type"] = "Turning Point",`,
        `            ["action"] = "Turning Point",`,
        `            ["x"] = ${xCoord},`,
        `            ["y"] = ${yCoord},`,
        `        }, -- end of [${luaIdx}]`,
      ].join('\n');
    })
    .join('\n');

  return [
    `["${safePresetName}"] = `,
    `{`,
    `${wpBlocks}`,
    `}, -- end of ["${safePresetName}"]`,
  ].join('\n');
}

export function generateKneeboardSvgCard(
  pkg: AtcFlightPlanPackage,
  kb: AtcFlightPlanPackage['kneeboards'][number]
): string {
  if (kb.generatedSvgContent) {
    return kb.generatedSvgContent;
  }
  return '';
}
