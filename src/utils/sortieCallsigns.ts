import {
  CalendarAuthorizedCallsignOption,
  CalendarEventAttendee,
  CalendarRsvpAirframeOption,
} from '../types';

export function getRoleBadgeStyle(role: string): string {
  switch (role.toLowerCase()) {
    case 'game_master':
    case 'gm':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'jtac':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'atc':
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40';
    case 'gci':
      return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40';
    case 'instructor':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'student':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'crew':
      return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
    case 'pilot':
    default:
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  }
}

export function getFallbackAuthorizedCallsigns(
  airframeName?: string | null,
  airframeAbbr?: string | null,
  squadronName?: string | null,
  isOpfor = false
): CalendarAuthorizedCallsignOption[] {
  const afText = `${airframeName || ''} ${airframeAbbr || ''}`.toLowerCase();
  const sqText = (squadronName || '').toLowerCase();

  const s507All: CalendarAuthorizedCallsignOption[] = [
    { callsign: 'Dagger', purpose: 'F-16 Viper', is_primary_for_airframe: false },
    { callsign: 'Hammer', purpose: 'JF-17 Thunder', is_primary_for_airframe: false },
    { callsign: 'Mace', purpose: 'Mirage F1', is_primary_for_airframe: false },
    { callsign: 'Spear', purpose: 'MiG-29 Fulcrum', is_primary_for_airframe: false },
    { callsign: 'Arrow', purpose: 'MiG-21bis', is_primary_for_airframe: false },
    { callsign: 'Axe', purpose: 'F-100D', is_primary_for_airframe: false },
  ];

  const s19All: CalendarAuthorizedCallsignOption[] = [
    { callsign: 'Shake', purpose: 'Logistics (CH-47F)', is_primary_for_airframe: false },
    { callsign: 'Bake', purpose: 'Attack (AH-64D)', is_primary_for_airframe: false },
    { callsign: 'Hawg', purpose: 'Attack (A-10C)', is_primary_for_airframe: false },
    { callsign: 'Wonder', purpose: 'Logistics (C-130J)', is_primary_for_airframe: false },
    { callsign: 'El Diablo', purpose: 'Recon (OH-58D)', is_primary_for_airframe: false },
  ];

  const prioritize = (
    primaryCallsign: string,
    pool: CalendarAuthorizedCallsignOption[]
  ): CalendarAuthorizedCallsignOption[] => {
    const primary = pool
      .filter((c) => c.callsign.toLowerCase() === primaryCallsign.toLowerCase())
      .map((c) => ({ ...c, is_primary_for_airframe: true }));
    const rest = pool
      .filter((c) => c.callsign.toLowerCase() !== primaryCallsign.toLowerCase())
      .map((c) => ({ ...c, is_primary_for_airframe: false }));
    return [...primary, ...rest];
  };

  let list: CalendarAuthorizedCallsignOption[] = [];

  if (afText.includes('f-16') || afText.includes('f16') || afText.includes('viper')) {
    list = prioritize('Dagger', s507All);
  } else if (afText.includes('jf-17') || afText.includes('jf17') || afText.includes('thunder')) {
    list = prioritize('Hammer', s507All);
  } else if (afText.includes('mirage') || afText.includes('f1')) {
    list = prioritize('Mace', s507All);
  } else if (afText.includes('mig-29') || afText.includes('mig29') || afText.includes('fulcrum')) {
    list = prioritize('Spear', s507All);
  } else if (afText.includes('mig-21') || afText.includes('mig21')) {
    list = prioritize('Arrow', s507All);
  } else if (afText.includes('f-100') || afText.includes('f100')) {
    list = prioritize('Axe', s507All);
  } else if (
    afText.includes('f/a-18') ||
    afText.includes('fa18') ||
    afText.includes('hornet') ||
    afText.includes('viggen') ||
    afText.includes('f-4') ||
    afText.includes('f4e') ||
    sqText.includes('449')
  ) {
    list = [{ callsign: 'Logan', purpose: 'All', is_primary_for_airframe: true }];
  } else if (
    afText.includes('f-14') ||
    afText.includes('f14') ||
    afText.includes('tomcat') ||
    sqText.includes('141')
  ) {
    list = [
      { callsign: 'Camelot', purpose: 'A2A', is_primary_for_airframe: true },
      { callsign: 'Gypsy', purpose: 'A2A', is_primary_for_airframe: false },
      { callsign: 'Black Knight', purpose: 'A2G', is_primary_for_airframe: false },
    ];
  } else if (afText.includes('ch-47') || afText.includes('ch47') || afText.includes('chinook')) {
    list = prioritize('Shake', s19All);
  } else if (afText.includes('ah-64') || afText.includes('ah64') || afText.includes('apache')) {
    list = prioritize('Bake', s19All);
  } else if (afText.includes('a-10') || afText.includes('a10') || afText.includes('thunderbolt')) {
    list = prioritize('Hawg', s19All);
  } else if (afText.includes('c-130') || afText.includes('c130') || afText.includes('hercules')) {
    list = prioritize('Wonder', s19All);
  } else if (afText.includes('oh-58') || afText.includes('oh58') || afText.includes('kiowa')) {
    list = prioritize('El Diablo', s19All);
  } else if (
    sqText.includes('19') ||
    afText.includes('uh-1') ||
    afText.includes('huey') ||
    afText.includes('mi-8') ||
    afText.includes('mi-24') ||
    afText.includes('ka-50') ||
    afText.includes('gazelle')
  ) {
    list = prioritize('Shake', s19All);
  } else if (sqText.includes('507')) {
    list = prioritize('Dagger', s507All);
  } else if (sqText.includes('777')) {
    list = [
      { callsign: 'Red Air', purpose: 'Aggressor', is_primary_for_airframe: true },
      { callsign: 'Bandit', purpose: 'Aggressor', is_primary_for_airframe: false },
    ];
  } else {
    list = [{ callsign: 'Overlord', purpose: 'Taskforce', is_primary_for_airframe: true }];
  }

  if (isOpfor) {
    const opforOpts: CalendarAuthorizedCallsignOption[] = [
      { callsign: 'Red Air', purpose: 'OPFOR Adversary', is_primary_for_airframe: true },
      { callsign: 'Bandit', purpose: 'OPFOR Adversary', is_primary_for_airframe: false },
    ];
    const seen = new Set(opforOpts.map((o) => o.callsign.toLowerCase()));
    const merged = [...opforOpts];
    list.forEach((item) => {
      if (!seen.has(item.callsign.toLowerCase())) {
        seen.add(item.callsign.toLowerCase());
        merged.push({ ...item, is_primary_for_airframe: false });
      }
    });
    return merged;
  }

  return list;
}

export function getAuthorizedCallsignsForOption(
  af: CalendarRsvpAirframeOption | undefined,
  isOpfor = false
): CalendarAuthorizedCallsignOption[] {
  if (af?.authorized_callsigns && af.authorized_callsigns.length > 0 && !isOpfor) {
    return af.authorized_callsigns;
  }
  const fallback = getFallbackAuthorizedCallsigns(
    af?.name,
    af?.abbreviation,
    af?.squadron_name,
    isOpfor
  );
  if (af?.authorized_callsigns && af.authorized_callsigns.length > 0 && isOpfor) {
    const seen = new Set<string>();
    const combined: CalendarAuthorizedCallsignOption[] = [];
    [...fallback, ...af.authorized_callsigns].forEach((c) => {
      const key = c.callsign.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(c);
      }
    });
    return combined;
  }
  return fallback;
}

export function resolveAttendeeCallsignMap(
  attendees: CalendarEventAttendee[]
): Map<number, string> {
  const result = new Map<number, string>();
  const takenByBase = new Map<string, Set<string>>();

  const markTaken = (base: string, slot: string) => {
    const key = base.toLowerCase();
    let set = takenByBase.get(key);
    if (!set) {
      set = new Set<string>();
      takenByBase.set(key, set);
    }
    set.add(slot);
  };

  const isTaken = (base: string, slot: string): boolean => {
    return takenByBase.get(base.toLowerCase())?.has(slot) ?? false;
  };

  attendees.forEach((att, idx) => {
    const keyId = att.id || idx + 1;
    const explicit = (att.flight_callsign || '').trim();
    if (explicit) {
      result.set(keyId, explicit);
      const match = explicit.match(/^(.+?)\s+(\d+)\s*-\s*(\d+)$/);
      if (match) {
        markTaken(match[1].trim(), `${Number(match[2])}-${Number(match[3])}`);
      }
    }
  });

  attendees.forEach((att, idx) => {
    const keyId = att.id || idx + 1;
    if (result.has(keyId)) return;

    const opts = getFallbackAuthorizedCallsigns(
      att.airframe_name,
      att.airframe_abbreviation,
      att.squadron_name,
      att.is_opfor
    );
    const base = opts[0]?.callsign || 'Overlord';

    for (let f = 1; f <= 50; f++) {
      for (let p = 1; p <= 4; p++) {
        const slot = `${f}-${p}`;
        if (!isTaken(base, slot)) {
          markTaken(base, slot);
          result.set(keyId, `${base} ${slot}`);
          return;
        }
      }
    }
  });

  return result;
}

export function getTakenSlotsForBaseCallsign(
  baseCallsign: string,
  attendees: CalendarEventAttendee[],
  excludeDiscordId?: string | null
): Map<string, string> {
  const taken = new Map<string, string>();
  const cleanBase = baseCallsign.replace(/\s+\d+\s*-\s*\d+$/, '').trim();
  if (!cleanBase) return taken;

  const resolvedMap = resolveAttendeeCallsignMap(attendees);

  attendees.forEach((att, idx) => {
    if (
      excludeDiscordId &&
      att.discord_id &&
      String(att.discord_id) === String(excludeDiscordId)
    ) {
      return;
    }

    const keyId = att.id || idx + 1;
    const effectiveCs = (att.flight_callsign || resolvedMap.get(keyId) || '').trim();
    if (!effectiveCs) return;

    const match = effectiveCs.match(/^(.+?)\s+(\d+)\s*-\s*(\d+)$/);
    if (match && match[1].trim().toLowerCase() === cleanBase.toLowerCase()) {
      const slot = `${Number(match[2])}-${Number(match[3])}`;
      taken.set(slot, att.callsign);
    }
  });

  return taken;
}

export function computeNextAvailableCallsign(
  baseCallsign: string,
  attendees: CalendarEventAttendee[],
  excludeDiscordId?: string | null
): string {
  const cleanBase = baseCallsign.replace(/\s+\d+\s*-\s*\d+$/, '').trim() || 'Overlord';
  const taken = getTakenSlotsForBaseCallsign(cleanBase, attendees, excludeDiscordId);

  for (let flight = 1; flight <= 50; flight++) {
    for (let pos = 1; pos <= 4; pos++) {
      const slot = `${flight}-${pos}`;
      if (!taken.has(slot)) {
        return `${cleanBase} ${slot}`;
      }
    }
  }

  return `${cleanBase} 1-1`;
}

export function parseFlightCallsign(rawCallsign: string): {
  prefix: string;
  flight: number;
  pos: number;
} {
  const match = rawCallsign.trim().match(/^(.+?)\s+(\d+)\s*-\s*(\d+)$/);
  if (match) {
    return {
      prefix: match[1].trim(),
      flight: Number(match[2]) || 1,
      pos: Number(match[3]) || 1,
    };
  }
  return {
    prefix: rawCallsign.trim() || 'Overlord',
    flight: 1,
    pos: 1,
  };
}

/**
 * Compare two RSVP attendees by flight callsign (e.g. Gypsy 1-1, Gypsy 1-2, Gypsy 2-1, Gypsy 10-1),
 * then by role rank on matching callsigns (Pilot/Instructor -> Student -> Crew -> Support),
 * then alphabetically by pilot name.
 */
export function compareFlightCallsigns(
  aCallsign?: string | null,
  bCallsign?: string | null,
  aRole?: string | null,
  bRole?: string | null,
  aPilot?: string | null,
  bPilot?: string | null
): number {
  const parse = (raw?: string | null): [number, string, number, number] => {
    const trimmed = (raw || '').trim();
    if (!trimmed) {
      return [1, '', 0, 0];
    }

    const flightMatch = trimmed.match(/^(.+?)\s+(\d+)\s*-\s*(\d+)$/);
    if (flightMatch) {
      return [0, flightMatch[1].trim().toLowerCase(), Number(flightMatch[2]), Number(flightMatch[3])];
    }

    const numMatch = trimmed.match(/^(.+?)[\s-]+(\d+)$/);
    if (numMatch) {
      return [0, numMatch[1].trim().toLowerCase(), Number(numMatch[2]), 0];
    }

    return [0, trimmed.toLowerCase(), 0, 0];
  };

  const pa = parse(aCallsign);
  const pb = parse(bCallsign);

  if (pa[0] !== pb[0]) return pa[0] - pb[0];

  const baseCmp = pa[1].localeCompare(pb[1], undefined, { sensitivity: 'base' });
  if (baseCmp !== 0) return baseCmp;

  if (pa[2] !== pb[2]) return pa[2] - pb[2];
  if (pa[3] !== pb[3]) return pa[3] - pb[3];

  const roleRank = (role?: string | null): number => {
    switch ((role || '').trim().toLowerCase()) {
      case 'pilot':
      case 'instructor':
        return 0;
      case 'student':
        return 1;
      case 'crew':
        return 2;
      case 'game_master':
      case 'gm':
      case 'jtac':
      case 'atc':
      case 'gci':
        return 3;
      default:
        return 2;
    }
  };

  const rankCmp = roleRank(aRole) - roleRank(bRole);
  if (rankCmp !== 0) return rankCmp;

  return (aPilot || '').trim().localeCompare((bPilot || '').trim(), undefined, {
    sensitivity: 'base',
  });
}
