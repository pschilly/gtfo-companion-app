import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTilt,
  ArrowClockwise,
  ArrowSquareOut,
  CalendarBlank,
  CalendarPlus,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Clock,
  Crosshair,
  DiscordLogo,
  Funnel,
  GlobeHemisphereWest,
  GraduationCap,
  House,
  Info,
  ListBullets,
  Lock,
  MapPin,
  MapTrifold,
  Note,
  PencilSimple,
  Radio,
  Repeat,
  ShieldCheck,
  ShieldWarning,
  Sparkle,
  SquaresFour,
  Sword,
  Target,
  Trash,
  UserCheck,
  Users,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { useFloatingWindows } from '../context/FloatingWindowsContext';
import { AttendeeCallsignControl } from '../components/AttendeeCallsignControl';
import { CalendarEventAttendancePanel } from '../components/CalendarEventAttendancePanel';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { AugmenteeBadge, SortieAarWorkbench } from '../components/SortieAarWorkbench';
import { applyDevOverridesToCalendarEvent } from '../utils/devPermissions';
import { compareFlightCallsigns } from '../utils/sortieCallsigns';
import {
  deleteCalendarEvent,
  fetchCalendarEventDetail,
  fetchCalendarEvents,
  submitCalendarEventRsvp,
} from '../services/calendarService';
import { openExternalUrl } from '../services/tauriBridge';
import {
  CalendarAuthorizedCallsignOption,
  CalendarEventAttendee,
  CalendarEventCategory,
  CalendarEventItem,
  CalendarRsvpAirframeOption,
  CalendarRsvpOptions,
} from '../types';

type EventFilterType = 'all' | 'campaign' | 'training' | 'event' | 'attending';
type ViewLayoutMode = 'grid' | 'agenda';

type CalendarContextMenuState =
  | {
      kind: 'day';
      x: number;
      y: number;
      dateKey: string;
      dateLabel: string;
    }
  | {
      kind: 'event';
      x: number;
      y: number;
      event: CalendarEventItem;
    };

function getEventVisualMeta(ev: CalendarEventItem): {
  badge: string;
  label: string;
  pillBg: string;
  badgeClass: string;
  agendaBoxClass: string;
  dotClass: string;
} {
  if (ev.type === 'campaign') {
    return {
      badge: 'OP',
      label: ev.type_label || 'Operation',
      pillBg: 'bg-amber-500/10 border-amber-500/30 hover:border-amber-400/70 hover:bg-amber-500/15',
      badgeClass: 'bg-amber-500/20 text-amber-300 border border-amber-500/30',
      agendaBoxClass: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
      dotClass: 'bg-amber-400',
    };
  }
  if (ev.type === 'training') {
    return {
      badge: 'TRG',
      label: ev.type_label || 'Training',
      pillBg: 'bg-sky-500/10 border-sky-500/30 hover:border-sky-400/70 hover:bg-sky-500/15',
      badgeClass: 'bg-sky-500/20 text-sky-300 border border-sky-500/30',
      agendaBoxClass: 'bg-sky-500/10 border-sky-500/30 text-sky-300',
      dotClass: 'bg-sky-400',
    };
  }

  switch (ev.event_category) {
    case 'community':
      return {
        badge: ev.category_badge || 'COM',
        label: ev.type_label || 'Community',
        pillBg: 'bg-teal-500/10 border-teal-500/30 hover:border-teal-400/70 hover:bg-teal-500/15',
        badgeClass: 'bg-teal-500/20 text-teal-300 border border-teal-500/30',
        agendaBoxClass: 'bg-teal-500/10 border-teal-500/30 text-teal-300',
        dotClass: 'bg-teal-400',
      };
    case 'administrative':
      return {
        badge: ev.category_badge || 'ADM',
        label: ev.type_label || 'Administrative',
        pillBg: 'bg-slate-500/10 border-slate-500/30 hover:border-slate-400/70 hover:bg-slate-500/15',
        badgeClass: 'bg-slate-500/20 text-slate-300 border border-slate-500/30',
        agendaBoxClass: 'bg-slate-500/10 border-slate-500/30 text-slate-300',
        dotClass: 'bg-slate-400',
      };
    case 'briefing':
      return {
        badge: ev.category_badge || 'BRF',
        label: ev.type_label || 'Briefing',
        pillBg: 'bg-indigo-500/10 border-indigo-500/30 hover:border-indigo-400/70 hover:bg-indigo-500/15',
        badgeClass: 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30',
        agendaBoxClass: 'bg-indigo-500/10 border-indigo-500/30 text-indigo-300',
        dotClass: 'bg-indigo-400',
      };
    case 'meeting':
    default:
      return {
        badge: ev.category_badge || 'MTG',
        label: ev.type_label || 'Meeting',
        pillBg: 'bg-violet-500/10 border-violet-500/30 hover:border-violet-400/70 hover:bg-violet-500/15',
        badgeClass: 'bg-violet-500/20 text-violet-300 border border-violet-500/30',
        agendaBoxClass: 'bg-violet-500/10 border-violet-500/30 text-violet-300',
        dotClass: 'bg-violet-400',
      };
  }
}

interface CalendarDayCell {
  dateKey: string;
  date: Date;
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  events: CalendarEventItem[];
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function toLocalDateKey(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatLocalTime(iso: string | null | undefined): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatFullDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Not set';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not set';
  return d.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function isUpcomingCalendarEvent(ev: CalendarEventItem, nowMs: number): boolean {
  if (ev.is_concluded || !ev.scheduled_at) return false;
  const startMs = new Date(ev.scheduled_at).getTime();
  if (Number.isNaN(startMs)) return false;
  if (ev.ends_at) {
    const endMs = new Date(ev.ends_at).getTime();
    if (!Number.isNaN(endMs)) {
      return endMs >= nowMs;
    }
  }
  return startMs >= nowMs;
}

function getRoleBadgeStyle(role: string): string {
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

/**
 * Fallback authorized callsigns by airframe / squadron matching the Member Portal squadrons table.
 */
function getFallbackAuthorizedCallsigns(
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

function getAuthorizedCallsignsForOption(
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

/**
 * Resolve display callsigns for all attendees on a sortie (preserving explicit flight_callsign
 * and assigning 1-1..1-4, 2-1..2-4 in order for any attendee without an explicit flight_callsign).
 */
function resolveAttendeeCallsignMap(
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

  // Pass 1: Explicit flight_callsign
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

  // Pass 2: Auto-assign sequential 1-1..1-4, 2-1..2-4 for any record missing flight_callsign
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

/**
 * Get the set of taken "flight-pos" slots (e.g. "1-1", "1-2") for a given base callsign on a sortie,
 * excluding the current user.
 */
function getTakenSlotsForBaseCallsign(
  baseCallsign: string,
  attendees: CalendarEventAttendee[],
  excludeDiscordId?: string | null
): Map<string, string> {
  const taken = new Map<string, string>(); // slot ("1-1") -> pilot name ("Cookie")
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

/**
 * Compute the next available callsign (e.g. "Dagger 1-1", "Dagger 1-2" ... "Dagger 1-4", "Dagger 2-1")
 * for a given base callsign among existing sortie attendees.
 */
function computeNextAvailableCallsign(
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

export const EventCalendarView: React.FC = () => {
  const {
    userSession,
    memberProfile,
    settings,
    setActiveTab,
    addLog,
    selectedCalendarEventUid,
    setSelectedCalendarEventUid,
    upcomingCalendarEvents,
    openCampaignMissionModal,
    trainingMapsList,
    openTrainingMap,
    calendarReturnContext,
    returnFromCalendarEvent,
    clearCalendarReturnContext,
    refreshCampaigns,
    refreshTrainingSorties,
    refreshTrainingMaps,
    syncCalendarEvents,
    syncMemberPortal,
    permissions,
    effectiveTier,
    devPermissionOverrides,
  } = useApp();

  const now = useMemo(() => new Date(), []);
  const initialTargetDate = useMemo(() => {
    if (!selectedCalendarEventUid) return null;
    const match = upcomingCalendarEvents.find((e) => e.uid === selectedCalendarEventUid);
    if (!match?.scheduled_at) return null;
    const dt = new Date(match.scheduled_at);
    return Number.isNaN(dt.getTime()) ? null : dt;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const hasExplicitInitialDateRef = useRef<boolean>(Boolean(initialTargetDate));

  const [currentYear, setCurrentYear] = useState<number>(() =>
    initialTargetDate ? initialTargetDate.getFullYear() : now.getFullYear()
  );
  const [currentMonth, setCurrentMonth] = useState<number>(() =>
    initialTargetDate ? initialTargetDate.getMonth() + 1 : now.getMonth() + 1
  ); // 1-12
  const [filterType, setFilterType] = useState<EventFilterType>('all');
  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'grid'
  );

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [rsvpOptions, setRsvpOptions] = useState<CalendarRsvpOptions>({
    campaign_airframes: [],
    training_airframes: [],
  });
  const [hasLoadedRsvpOptions, setHasLoadedRsvpOptions] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Selected event modal state
  const [selectedEventUid, setSelectedEventUid] = useState<string | null>(
    () => selectedCalendarEventUid || null
  );

  const handleCloseEventModal = useCallback(() => {
    setSelectedEventUid(null);
    setConfirmDeleteEvent(false);
    if (calendarReturnContext) {
      returnFromCalendarEvent();
    }
  }, [calendarReturnContext, returnFromCalendarEvent]);

  const handleStayOnCalendar = useCallback(() => {
    clearCalendarReturnContext();
    setSelectedEventUid(null);
  }, [clearCalendarReturnContext]);

  // RSVP Form state inside modal
  const [rsvpCategory, setRsvpCategory] = useState<'flight' | 'support'>('flight');
  const [rsvpAirframeId, setRsvpAirframeId] = useState<number | ''>('');
  const [rsvpRole, setRsvpRole] = useState<string>('pilot');
  const [rsvpSide, setRsvpSide] = useState<'blufor' | 'opfor'>('blufor');
  const [rsvpCallsign, setRsvpCallsign] = useState<string>('');
  const [rsvpNotes, setRsvpNotes] = useState<string>('');
  const [isSubmittingRsvp, setIsSubmittingRsvp] = useState<boolean>(false);
  const [rsvpFeedback, setRsvpFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Non-sortie event delete state
  const [confirmDeleteEvent, setConfirmDeleteEvent] = useState(false);
  const [isDeletingEvent, setIsDeletingEvent] = useState(false);
  const [contextMenu, setContextMenu] = useState<CalendarContextMenuState | null>(null);

  const {
    revisions: floatingRevisions,
    lastSaved: floatingLastSaved,
    openCalendarEventWindow,
    openTrainingMissionWindow,
  } = useFloatingWindows();
  const lastCalendarRevisionRef = useRef(floatingRevisions.calendarEvent);
  const lastTrainingRevisionRef = useRef(floatingRevisions.trainingMission);

  const allowedCalendarCategories = useMemo<CalendarEventCategory[]>(() => {
    const fromPerms = permissions.crud.calendar.allowed_event_categories;
    if (Array.isArray(fromPerms)) {
      return fromPerms;
    }
    return permissions.crud.calendar.can_create_event
      ? ['meeting', 'community', 'administrative', 'briefing']
      : [];
  }, [permissions.crud.calendar.allowed_event_categories, permissions.crud.calendar.can_create_event]);
  const canCreateCalendarEvent =
    Boolean(permissions.crud.calendar.can_create_event) && allowedCalendarCategories.length > 0;
  const defaultCreateCategory: CalendarEventCategory =
    allowedCalendarCategories[0] || 'community';
  const isCommunityOnlyEventCreator =
    allowedCalendarCategories.length === 1 && allowedCalendarCategories[0] === 'community';
  const canCreateTrainingSortie = Boolean(permissions.crud.training_sorties.can_create);
  const hasDayContextMenuActions = canCreateCalendarEvent || canCreateTrainingSortie;

  useEffect(() => {
    if (!contextMenu) return;

    const closeMenu = () => setContextMenu(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };

    window.addEventListener('click', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu]);

  const loadCalendar = useCallback(
    async (year?: number, month?: number, silent = false) => {
      if (!silent) {
        setIsLoading(true);
      }
      setErrorMessage(null);

      try {
        const res = await fetchCalendarEvents(
          settings.memberPortalApiUrl,
          {
            year,
            month,
            type: 'all',
            discord_id: userSession?.id,
          },
          userSession?.accessToken
        );

        if (res.year && res.month) {
          setCurrentYear(res.year);
          setCurrentMonth(res.month);
        }

        setEvents(res.events || []);
        if (res.rsvp_options) {
          setRsvpOptions(res.rsvp_options);
          setHasLoadedRsvpOptions(true);
        }
      } catch (err: any) {
        const msg = err?.message || 'Unable to load Event Calendar from Member Portal.';
        setErrorMessage(msg);
        addLog('error', 'PORTAL', `[Calendar] ${msg}`);
      } finally {
        setIsLoading(false);
      }
    },
    [settings.memberPortalApiUrl, userSession?.id, userSession?.accessToken, addLog]
  );

  const [hasInitialized, setHasInitialized] = useState(false);

  useEffect(() => {
    if (!hasInitialized) {
      setHasInitialized(true);
      if (hasExplicitInitialDateRef.current) {
        loadCalendar(currentYear, currentMonth);
      } else {
        loadCalendar(undefined, undefined);
      }
    } else {
      loadCalendar(currentYear, currentMonth);
    }
  }, [currentYear, currentMonth, hasInitialized, loadCalendar]);

  useEffect(() => {
    if (floatingRevisions.calendarEvent === lastCalendarRevisionRef.current) {
      return;
    }
    lastCalendarRevisionRef.current = floatingRevisions.calendarEvent;
    const saved = floatingLastSaved.calendarEvent;
    if (!saved) return;
    let targetYear = currentYear;
    let targetMonth = currentMonth;
    if (saved.primaryEvent?.scheduled_at) {
      const dt = new Date(saved.primaryEvent.scheduled_at);
      if (!Number.isNaN(dt.getTime())) {
        targetYear = dt.getFullYear();
        targetMonth = dt.getMonth() + 1;
        setCurrentYear(targetYear);
        setCurrentMonth(targetMonth);
      }
    }
    void loadCalendar(targetYear, targetMonth, true);
    if (saved.primaryEvent?.uid) {
      setSelectedEventUid(saved.primaryEvent.uid);
    }
  }, [
    floatingRevisions.calendarEvent,
    floatingLastSaved.calendarEvent,
    currentYear,
    currentMonth,
    loadCalendar,
  ]);

  useEffect(() => {
    if (floatingRevisions.trainingMission === lastTrainingRevisionRef.current) {
      return;
    }
    lastTrainingRevisionRef.current = floatingRevisions.trainingMission;
    const saved = floatingLastSaved.trainingMission;
    if (!saved) return;
    let targetYear = currentYear;
    let targetMonth = currentMonth;
    if (saved.sortie?.scheduled_at) {
      const dt = new Date(saved.sortie.scheduled_at);
      if (!Number.isNaN(dt.getTime())) {
        targetYear = dt.getFullYear();
        targetMonth = dt.getMonth() + 1;
        setCurrentYear(targetYear);
        setCurrentMonth(targetMonth);
      }
    }
    void loadCalendar(targetYear, targetMonth, true);
    if (saved.sortie?.uid) {
      setSelectedEventUid(saved.sortie.uid);
    }
  }, [
    floatingRevisions.trainingMission,
    floatingLastSaved.trainingMission,
    currentYear,
    currentMonth,
    loadCalendar,
  ]);

  // Synchronize external event deep-link (e.g. from HomeView or Notifications)
  useEffect(() => {
    if (!selectedCalendarEventUid) return;
    setSelectedEventUid(selectedCalendarEventUid);

    const target =
      events.find((e) => e.uid === selectedCalendarEventUid) ||
      upcomingCalendarEvents.find((e) => e.uid === selectedCalendarEventUid);

    if (target?.scheduled_at) {
      const dt = new Date(target.scheduled_at);
      if (!Number.isNaN(dt.getTime())) {
        const y = dt.getFullYear();
        const m = dt.getMonth() + 1;
        if (y !== currentYear) setCurrentYear(y);
        if (m !== currentMonth) setCurrentMonth(m);
      }
    }

    setSelectedCalendarEventUid(null);
  }, [
    selectedCalendarEventUid,
    events,
    upcomingCalendarEvents,
    currentYear,
    currentMonth,
    setSelectedCalendarEventUid,
  ]);

  const attemptedDetailFetchRef = useRef<Set<string>>(new Set());

  const selectedEvent = useMemo(() => {
    if (!selectedEventUid) return null;
    const raw =
      events.find((e) => e.uid === selectedEventUid) ||
      upcomingCalendarEvents.find((e) => e.uid === selectedEventUid) ||
      null;
    return raw ? applyDevOverridesToCalendarEvent(raw, devPermissionOverrides, effectiveTier) : null;
  }, [events, upcomingCalendarEvents, selectedEventUid, devPermissionOverrides, effectiveTier]);

  // If a deep-linked UID (e.g. a past/completed sortie from Campaign Missions) is not in the loaded month,
  // fetch its full detail from the portal API and navigate the calendar grid to that sortie's month.
  useEffect(() => {
    if (!selectedEventUid || selectedEvent || isLoading) return;
    if (attemptedDetailFetchRef.current.has(selectedEventUid)) return;

    const match = selectedEventUid.match(/^(campaign|training|event)-(\d+)$/i);
    if (!match) return;

    const evType = match[1].toLowerCase() as 'campaign' | 'training' | 'event';
    const evId = Number(match[2]);
    if (!Number.isFinite(evId) || evId <= 0) return;

    attemptedDetailFetchRef.current.add(selectedEventUid);

    let cancelled = false;
    fetchCalendarEventDetail(
      settings.memberPortalApiUrl,
      evType,
      evId,
      userSession?.id,
      userSession?.accessToken
    )
      .then((res) => {
        if (cancelled || !res?.event) return;
        if (res.rsvp_options) {
          setRsvpOptions(res.rsvp_options);
          setHasLoadedRsvpOptions(true);
        }
        setEvents((prev) => {
          if (prev.some((e) => e.uid === res.event.uid)) return prev;
          return [...prev, res.event];
        });
        if (res.event.scheduled_at) {
          const dt = new Date(res.event.scheduled_at);
          if (!Number.isNaN(dt.getTime())) {
            const y = dt.getFullYear();
            const m = dt.getMonth() + 1;
            if (y !== currentYear) setCurrentYear(y);
            if (m !== currentMonth) setCurrentMonth(m);
          }
        }
      })
      .catch((err) => {
        console.warn('fetchCalendarEventDetail fallback error:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [
    currentMonth,
    currentYear,
    isLoading,
    selectedEvent,
    selectedEventUid,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
    userSession?.id,
  ]);

  const isCoreMember = useMemo(() => {
    if (
      import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      devPermissionOverrides.tierOverride !== 'default'
    ) {
      return effectiveTier === 'core';
    }
    if (selectedEvent?.is_core_member !== undefined) {
      return Boolean(selectedEvent.is_core_member);
    }
    if (rsvpOptions.is_core_member !== undefined) {
      return Boolean(rsvpOptions.is_core_member);
    }
    return memberProfile.rosterTier === 'CORE';
  }, [
    devPermissionOverrides.enabled,
    devPermissionOverrides.tierOverride,
    effectiveTier,
    selectedEvent?.is_core_member,
    rsvpOptions.is_core_member,
    memberProfile.rosterTier,
  ]);

  const hasBasicMembership = useMemo(() => {
    if (
      import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      devPermissionOverrides.tierOverride !== 'default'
    ) {
      return effectiveTier === 'core' || effectiveTier === 'community';
    }
    if (selectedEvent?.has_basic_membership !== undefined) {
      return Boolean(selectedEvent.has_basic_membership);
    }
    if (rsvpOptions.has_basic_membership !== undefined) {
      return Boolean(rsvpOptions.has_basic_membership);
    }
    return memberProfile.rosterTier === 'CORE' || memberProfile.rosterTier === 'Community';
  }, [
    devPermissionOverrides.enabled,
    devPermissionOverrides.tierOverride,
    effectiveTier,
    selectedEvent?.has_basic_membership,
    rsvpOptions.has_basic_membership,
    memberProfile.rosterTier,
  ]);

  // Available airframes for the currently selected event
  const availableAirframesForSelectedEvent = useMemo<CalendarRsvpAirframeOption[]>(() => {
    if (!selectedEvent) return [];
    if (selectedEvent.type === 'campaign' && !isCoreMember) return [];
    if (selectedEvent.type === 'training' && !hasBasicMembership) return [];

    if (hasLoadedRsvpOptions) {
      return selectedEvent.type === 'campaign'
        ? rsvpOptions.campaign_airframes || []
        : rsvpOptions.training_airframes || [];
    }

    // Strict fallback only before API rsvp_options have loaded
    if (selectedEvent.type === 'campaign') {
      if (!isCoreMember) return [];
      return (memberProfile.qualifiedAirframes || [])
        .filter((af) => {
          if (typeof af.id !== 'number') return false;
          const status = (af.status || 'qualified').toLowerCase();
          if (status !== 'qualified') return false;
          return Boolean(af.isPilot) || Boolean(af.isCrew);
        })
        .map((af) => {
          const roles: Array<{ value: string; label: string }> = [];
          if (af.isPilot) roles.push({ value: 'pilot', label: 'Pilot' });
          if (af.isCrew) roles.push({ value: 'crew', label: 'Aircrew / RIO / WSO / CPG' });
          return {
            id: af.id as number,
            name: af.name,
            abbreviation: af.abbreviation || af.name,
            is_primary: Boolean(af.isPrimary),
            status: af.status || 'qualified',
            allowed_roles: roles,
          };
        })
        .filter((af) => af.allowed_roles.length > 0);
    }

    if (!hasBasicMembership) return [];
    return (memberProfile.qualifiedAirframes || [])
      .filter((af) => {
        if (typeof af.id !== 'number') return false;
        const status = (af.status || 'qualified').toLowerCase();
        if (status === 'in_training') return true;
        return status === 'qualified' && (Boolean(af.isPilot) || Boolean(af.isCrew));
      })
      .map((af) => {
        const status = (af.status || 'qualified').toLowerCase();
        const roles: Array<{ value: string; label: string }> = [];
        if (af.isPilot) roles.push({ value: 'pilot', label: 'Pilot' });
        if (af.isCrew) roles.push({ value: 'crew', label: 'Aircrew / RIO / WSO / CPG' });
        if (af.isInstructor) roles.push({ value: 'instructor', label: 'Instructor / Lead' });
        if (status === 'in_training') roles.push({ value: 'student', label: 'Student / Trainee' });
        return {
          id: af.id as number,
          name: af.name,
          abbreviation: af.abbreviation || af.name,
          is_primary: Boolean(af.isPrimary),
          status: af.status || 'qualified',
          allowed_roles: roles,
        };
      })
      .filter((af) => af.allowed_roles.length > 0);
  }, [
    selectedEvent,
    hasLoadedRsvpOptions,
    rsvpOptions,
    isCoreMember,
    hasBasicMembership,
    memberProfile.qualifiedAirframes,
  ]);

  // Available roles for the currently selected airframe
  const availableRolesForSelectedAirframe = useMemo(() => {
    if (!selectedEvent) return [];
    const found = availableAirframesForSelectedEvent.find(
      (a) => a.id === Number(rsvpAirframeId)
    );
    if (found && found.allowed_roles && found.allowed_roles.length > 0) {
      return found.allowed_roles;
    }
    return [];
  }, [selectedEvent, availableAirframesForSelectedEvent, rsvpAirframeId]);

  // Authorized callsigns for the currently selected airframe & side
  const authorizedCallsignsForSelectedAirframe = useMemo<
    CalendarAuthorizedCallsignOption[]
  >(() => {
    if (!selectedEvent) return [];
    const found = availableAirframesForSelectedEvent.find(
      (a) => a.id === Number(rsvpAirframeId)
    );
    const isOpfor =
      selectedEvent.type === 'campaign' && rsvpSide === 'opfor';
    return getAuthorizedCallsignsForOption(found, isOpfor);
  }, [selectedEvent, availableAirframesForSelectedEvent, rsvpAirframeId, rsvpSide]);

  // Support role options allocated for this campaign sortie
  // Holders of SUP-ATC or SUP-GCI may fill either ATC or GCI slots (requires CORE membership).
  const hasAtcGciQualification = useMemo(() => {
    return (memberProfile.certificates || []).some(
      (c) => c.isIssued && ['SUP-ATC', 'SUP-GCI'].includes((c.code || '').toUpperCase())
    );
  }, [memberProfile.certificates]);

  const hasJtacQualification = useMemo(() => {
    return (memberProfile.certificates || []).some(
      (c) => c.isIssued && (c.code || '').toUpperCase() === 'SUP-JTAC'
    );
  }, [memberProfile.certificates]);

  const supportRoleOptions = useMemo(() => {
    if (!selectedEvent || selectedEvent.type !== 'campaign') return [];
    const atcGciEligible =
      isCoreMember &&
      (hasAtcGciQualification ||
        Boolean(selectedEvent.can_rsvp_atc) ||
        Boolean(selectedEvent.can_rsvp_gci));

    const jtacEligible =
      isCoreMember &&
      (hasJtacQualification || Boolean(selectedEvent.can_rsvp_jtac));

    const gmEligible = isCoreMember && Boolean(selectedEvent.can_rsvp_game_master);

    const options = [];
    if ((selectedEvent.game_master_slots ?? 0) > 0) {
      options.push({
        value: 'game_master',
        label: 'Game Master (GM)',
        short_label: 'GM',
        lockHint: 'Requires CORE Member + GM role',
        totalSlots: selectedEvent.game_master_slots ?? 0,
        occupiedSlots: selectedEvent.game_master_count ?? 0,
        available: Boolean(selectedEvent.has_available_game_master_slots),
        eligible: gmEligible,
        active: selectedEvent.my_rsvp?.role === 'game_master',
      });
    }
    if ((selectedEvent.jtac_slots ?? 0) > 0) {
      options.push({
        value: 'jtac',
        label: 'JTAC',
        short_label: 'JTAC',
        lockHint: 'Requires CORE Member + SUP-JTAC',
        totalSlots: selectedEvent.jtac_slots ?? 0,
        occupiedSlots: selectedEvent.jtac_count ?? 0,
        available: Boolean(selectedEvent.has_available_jtac_slots),
        eligible: jtacEligible,
        active: selectedEvent.my_rsvp?.role === 'jtac',
      });
    }
    if ((selectedEvent.atc_slots ?? 0) > 0) {
      options.push({
        value: 'atc',
        label: 'Air Traffic Control (ATC)',
        short_label: 'ATC',
        lockHint: 'Requires CORE Member + SUP-ATC / SUP-GCI',
        totalSlots: selectedEvent.atc_slots ?? 0,
        occupiedSlots: selectedEvent.atc_count ?? 0,
        available: Boolean(selectedEvent.has_available_atc_slots),
        eligible: atcGciEligible,
        active: selectedEvent.my_rsvp?.role === 'atc',
      });
    }
    if ((selectedEvent.gci_slots ?? 0) > 0) {
      options.push({
        value: 'gci',
        label: 'Ground-Controlled Interceptor (GCI)',
        short_label: 'GCI',
        lockHint: 'Requires CORE Member + SUP-ATC / SUP-GCI',
        totalSlots: selectedEvent.gci_slots ?? 0,
        occupiedSlots: selectedEvent.gci_count ?? 0,
        available: Boolean(selectedEvent.has_available_gci_slots),
        eligible: atcGciEligible,
        active: selectedEvent.my_rsvp?.role === 'gci',
      });
    }
    return options;
  }, [selectedEvent, isCoreMember, hasAtcGciQualification, hasJtacQualification]);

  const hasEligibleSupportOption = useMemo(() => {
    return supportRoleOptions.some((opt) => opt.eligible);
  }, [supportRoleOptions]);

  const canRsvpSelectedEvent = useMemo(() => {
    if (!selectedEvent) return false;
    if (selectedEvent.type === 'event') {
      return selectedEvent.can_rsvp_event !== undefined
        ? Boolean(selectedEvent.can_rsvp_event)
        : hasBasicMembership;
    }
    if (selectedEvent.type === 'campaign') {
      return (
        isCoreMember &&
        (availableAirframesForSelectedEvent.length > 0 || hasEligibleSupportOption)
      );
    }
    return hasBasicMembership && availableAirframesForSelectedEvent.length > 0;
  }, [
    selectedEvent,
    isCoreMember,
    hasBasicMembership,
    availableAirframesForSelectedEvent.length,
    hasEligibleSupportOption,
  ]);

  const isSupportRole = useMemo(() => {
    return ['game_master', 'gm', 'jtac', 'atc', 'gci'].includes((rsvpRole || '').toLowerCase());
  }, [rsvpRole]);

  // Resolved callsigns map for all attendees on the selected event
  const resolvedAttendeeCallsigns = useMemo(() => {
    if (!selectedEvent) return new Map<number, string>();
    return resolveAttendeeCallsignMap(selectedEvent.attendees || []);
  }, [selectedEvent]);

  // Parse current rsvpCallsign into prefix + flight + pos
  const parsedRsvpCallsign = useMemo(() => {
    const trimmed = rsvpCallsign.trim();
    const match = trimmed.match(/^(.+?)\s+(\d+)\s*-\s*(\d+)$/);
    if (match) {
      return {
        prefix: match[1].trim(),
        flight: Math.max(1, Math.min(9, Number(match[2]) || 1)),
        pos: Math.max(1, Math.min(4, Number(match[3]) || 1)),
      };
    }
    const defaultPrefix =
      authorizedCallsignsForSelectedAirframe[0]?.callsign ||
      trimmed ||
      'Overlord';
    return {
      prefix: defaultPrefix,
      flight: 1,
      pos: 1,
    };
  }, [rsvpCallsign, authorizedCallsignsForSelectedAirframe]);

  // Taken slots for the currently selected callsign prefix (excluding current user)
  const takenSlotsForCurrentPrefix = useMemo(() => {
    if (!selectedEvent) return new Map<string, string>();
    return getTakenSlotsForBaseCallsign(
      parsedRsvpCallsign.prefix,
      selectedEvent.attendees || [],
      userSession?.id
    );
  }, [selectedEvent, parsedRsvpCallsign.prefix, userSession?.id]);

  // Initialize RSVP form state whenever selectedEvent changes
  useEffect(() => {
    if (!selectedEvent) {
      setRsvpFeedback(null);
      return;
    }

    setRsvpFeedback(null);

    if (selectedEvent.my_rsvp) {
      const myRole = (selectedEvent.my_rsvp.role || 'pilot').toLowerCase();
      const isSupport = ['game_master', 'gm', 'jtac', 'atc', 'gci'].includes(myRole);
      setRsvpCategory(isSupport ? 'support' : 'flight');
      const existingAfId = selectedEvent.my_rsvp.airframe_id;
      setRsvpAirframeId(existingAfId ?? '');
      setRsvpRole(selectedEvent.my_rsvp.role || (isSupport ? myRole : 'pilot'));
      const isOpfor = Boolean(selectedEvent.my_rsvp.is_opfor);
      setRsvpSide(isOpfor ? 'opfor' : 'blufor');
      setRsvpNotes(selectedEvent.my_rsvp.notes || '');

      const savedCallsign =
        selectedEvent.my_rsvp.flight_callsign ||
        selectedEvent.my_rsvp.callsign ||
        resolvedAttendeeCallsigns.get(selectedEvent.my_rsvp.id);

      if (savedCallsign) {
        setRsvpCallsign(savedCallsign);
      } else if (isSupport) {
        setRsvpCallsign(selectedEvent.my_rsvp.role_label || 'Game Master');
      } else {
        const afOpt = availableAirframesForSelectedEvent.find(
          (a) => a.id === Number(existingAfId)
        );
        const authList = getAuthorizedCallsignsForOption(afOpt, isOpfor);
        const base = authList[0]?.callsign || 'Overlord';
        setRsvpCallsign(
          computeNextAvailableCallsign(
            base,
            selectedEvent.attendees || [],
            userSession?.id
          )
        );
      }
    } else {
      const shouldDefaultSupport =
        selectedEvent.type === 'campaign' &&
        isCoreMember &&
        availableAirframesForSelectedEvent.length === 0 &&
        hasEligibleSupportOption;

      if (shouldDefaultSupport) {
        const firstEligible =
          supportRoleOptions.find((o) => o.eligible && (o.available || o.active)) ||
          supportRoleOptions.find((o) => o.eligible) ||
          supportRoleOptions[0];
        setRsvpCategory('support');
        setRsvpAirframeId('');
        setRsvpRole(firstEligible?.value || 'atc');
        setRsvpSide('blufor');
        setRsvpNotes('');
        setRsvpCallsign(firstEligible?.label || 'Support');
      } else {
        setRsvpCategory('flight');
        const primaryAf =
          availableAirframesForSelectedEvent.find((a) => a.is_primary) ||
          availableAirframesForSelectedEvent[0];
        const defaultAfId = primaryAf ? primaryAf.id : '';
        setRsvpAirframeId(defaultAfId);

        const defaultRole =
          primaryAf?.allowed_roles?.[0]?.value || '';
        setRsvpRole(defaultRole);
        setRsvpSide('blufor');
        setRsvpNotes('');

        const authList = getAuthorizedCallsignsForOption(primaryAf, false);
        const base = authList[0]?.callsign || 'Overlord';
        setRsvpCallsign(
          computeNextAvailableCallsign(
            base,
            selectedEvent.attendees || [],
            userSession?.id
          )
        );
      }
    }
  }, [
    selectedEvent?.uid,
    selectedEvent?.is_attending,
    availableAirframesForSelectedEvent,
    resolvedAttendeeCallsigns,
    userSession?.id,
    isCoreMember,
    hasEligibleSupportOption,
    supportRoleOptions,
  ]);

  const handleAirframeChange = (newAirframeId: number | '') => {
    setRsvpAirframeId(newAirframeId);
    const af = availableAirframesForSelectedEvent.find(
      (a) => a.id === Number(newAirframeId)
    );
    if (af && af.allowed_roles.length > 0) {
      const stillValid = af.allowed_roles.some((r) => r.value === rsvpRole);
      if (!stillValid) {
        setRsvpRole(af.allowed_roles[0].value);
      }
    }
    if (selectedEvent && af) {
      const isOpfor =
        selectedEvent.type === 'campaign' && rsvpSide === 'opfor';
      const authList = getAuthorizedCallsignsForOption(af, isOpfor);
      const base = authList[0]?.callsign || 'Overlord';
      setRsvpCallsign(
        computeNextAvailableCallsign(
          base,
          selectedEvent.attendees || [],
          userSession?.id
        )
      );
    }
  };

  const handleSideChange = (newSide: 'blufor' | 'opfor') => {
    setRsvpSide(newSide);
    if (selectedEvent) {
      const af = availableAirframesForSelectedEvent.find(
        (a) => a.id === Number(rsvpAirframeId)
      );
      const authList = getAuthorizedCallsignsForOption(af, newSide === 'opfor');
      const base = authList[0]?.callsign || 'Overlord';
      setRsvpCallsign(
        computeNextAvailableCallsign(
          base,
          selectedEvent.attendees || [],
          userSession?.id
        )
      );
    }
  };

  const handleCallsignPrefixChange = (newPrefix: string) => {
    if (!selectedEvent) return;
    setRsvpCallsign(
      computeNextAvailableCallsign(
        newPrefix,
        selectedEvent.attendees || [],
        userSession?.id
      )
    );
  };

  const handleCallsignNumberChange = (newFlight: number, newPos: number) => {
    const prefix = parsedRsvpCallsign.prefix || 'Overlord';
    setRsvpCallsign(`${prefix} ${newFlight}-${newPos}`);
  };

  const handlePrevMonth = () => {
    if (currentMonth === 1) {
      setCurrentYear((y) => y - 1);
      setCurrentMonth(12);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 12) {
      setCurrentYear((y) => y + 1);
      setCurrentMonth(1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleToday = () => {
    const today = new Date();
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth() + 1);
  };

  // Base events scoped by layout mode (Agenda shows upcoming events only)
  const activeBaseEvents = useMemo(() => {
    if (layoutMode !== 'agenda') {
      return events;
    }
    const nowMs = Date.now();
    return events
      .filter((ev) => isUpcomingCalendarEvent(ev, nowMs))
      .sort((a, b) => {
        const tA = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        const tB = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
        return tA - tB;
      });
  }, [events, layoutMode]);

  // Filtered events
  const filteredEvents = useMemo(() => {
    return activeBaseEvents.filter((ev) => {
      if (filterType === 'campaign') return ev.type === 'campaign';
      if (filterType === 'training') return ev.type === 'training';
      if (filterType === 'event') return ev.type === 'event';
      if (filterType === 'attending') return ev.is_attending;
      return true;
    });
  }, [activeBaseEvents, filterType]);

  // Build 7-day calendar grid cells (Sunday to Saturday)
  const calendarWeeks = useMemo<CalendarDayCell[][]>(() => {
    const firstOfMonth = new Date(currentYear, currentMonth - 1, 1);
    const lastOfMonth = new Date(currentYear, currentMonth, 0);

    // Start on Sunday on or before firstOfMonth
    const gridStart = new Date(firstOfMonth);
    gridStart.setDate(firstOfMonth.getDate() - firstOfMonth.getDay());

    // End on Saturday on or after lastOfMonth
    const gridEnd = new Date(lastOfMonth);
    gridEnd.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()));

    const eventsByDateKey = new Map<string, CalendarEventItem[]>();
    filteredEvents.forEach((ev) => {
      const d = ev.scheduled_at ? new Date(ev.scheduled_at) : null;
      const key =
        d && !Number.isNaN(d.getTime())
          ? toLocalDateKey(d)
          : '';
      if (!key) return;
      const list = eventsByDateKey.get(key) || [];
      list.push(ev);
      eventsByDateKey.set(key, list);
    });

    const todayKey = toLocalDateKey(new Date());
    const weeks: CalendarDayCell[][] = [];
    let currentWeek: CalendarDayCell[] = [];

    const cursor = new Date(gridStart);
    while (cursor <= gridEnd) {
      const dateKey = toLocalDateKey(cursor);
      const dayEvents = (eventsByDateKey.get(dateKey) || []).sort((a, b) => {
        const tA = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        const tB = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
        return tA - tB;
      });

      currentWeek.push({
        dateKey,
        date: new Date(cursor),
        dayNumber: cursor.getDate(),
        isCurrentMonth: cursor.getMonth() === currentMonth - 1,
        isToday: dateKey === todayKey,
        events: dayEvents,
      });

      if (currentWeek.length === 7) {
        weeks.push(currentWeek);
        currentWeek = [];
      }

      cursor.setDate(cursor.getDate() + 1);
    }

    return weeks;
  }, [currentYear, currentMonth, filteredEvents]);

  // Stats counters for current view
  const stats = useMemo(() => {
    const campaignCount = activeBaseEvents.filter((e) => e.type === 'campaign').length;
    const trainingCount = activeBaseEvents.filter((e) => e.type === 'training').length;
    const eventCount = activeBaseEvents.filter((e) => e.type === 'event').length;
    const attendingCount = activeBaseEvents.filter((e) => e.is_attending).length;
    return {
      total: activeBaseEvents.length,
      campaignCount,
      trainingCount,
      eventCount,
      attendingCount,
    };
  }, [activeBaseEvents]);

  // Upcoming events from today onwards
  const upcomingEvents = useMemo(() => {
    const nowMs = Date.now() - 2 * 60 * 60 * 1000;
    return filteredEvents
      .filter((e) => {
        if (!e.scheduled_at) return false;
        return new Date(e.scheduled_at).getTime() >= nowMs && !e.is_concluded;
      })
      .sort((a, b) => {
        const tA = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
        const tB = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
        return tA - tB;
      });
  }, [filteredEvents]);

  const handleSubmitRsvp = async (action: 'attend' | 'cancel') => {
    if (!selectedEvent) return;

    const isCustomEvent = selectedEvent.type === 'event';

    if (!isCustomEvent && action === 'attend' && !isSupportRole && !rsvpAirframeId) {
      setRsvpFeedback({
        type: 'error',
        message: 'Please select a qualified aircraft before confirming your RSVP.',
      });
      return;
    }

    setIsSubmittingRsvp(true);
    setRsvpFeedback(null);

    try {
      const submittedCallsign =
        !isCustomEvent && action === 'attend' ? rsvpCallsign.trim() || null : null;

      const response = await submitCalendarEventRsvp(
        settings.memberPortalApiUrl,
        selectedEvent.type,
        selectedEvent.id,
        {
          discord_id: userSession?.id || '',
          action,
          airframe_id:
            !isCustomEvent && action === 'attend' && !isSupportRole && rsvpAirframeId
              ? Number(rsvpAirframeId)
              : null,
          role: !isCustomEvent && action === 'attend' ? rsvpRole : undefined,
          is_opfor:
            action === 'attend' && selectedEvent.type === 'campaign' && !isSupportRole
              ? rsvpSide === 'opfor'
              : false,
          callsign: submittedCallsign,
          notes:
            action === 'attend' && (selectedEvent.type === 'training' || isCustomEvent)
              ? rsvpNotes.trim() || null
              : null,
        },
        userSession?.accessToken
      );

      if (response.rsvp_options) {
        setRsvpOptions(response.rsvp_options);
        setHasLoadedRsvpOptions(true);
      }

      const updatedEvent = response.event;
      if (updatedEvent) {
        if (action === 'attend' && submittedCallsign) {
          if (updatedEvent.my_rsvp && !updatedEvent.my_rsvp.flight_callsign) {
            updatedEvent.my_rsvp.flight_callsign = submittedCallsign;
            updatedEvent.my_rsvp.callsign = submittedCallsign;
          }
          updatedEvent.attendees = (updatedEvent.attendees || []).map((att) => {
            if (
              (userSession?.id &&
                att.discord_id &&
                String(att.discord_id) === String(userSession.id)) ||
              (updatedEvent.my_rsvp && att.id === updatedEvent.my_rsvp.id)
            ) {
              return {
                ...att,
                flight_callsign: att.flight_callsign || submittedCallsign,
              };
            }
            return att;
          });
        }

        setEvents((prev) =>
          prev.map((item) =>
            item.uid === updatedEvent.uid ? updatedEvent : item
          )
        );
      }

      if (selectedEvent.type === 'campaign') {
        void refreshCampaigns();
      }

      setRsvpFeedback({
        type: 'success',
        message:
          response.message ||
          (action === 'cancel' ? 'RSVP cancelled.' : 'RSVP saved.'),
      });

      addLog(
        'success',
        'PORTAL',
        `[Calendar] ${response.message || 'Updated sortie RSVP.'}`
      );
    } catch (err: any) {
      const msg = err?.message || 'Failed to update RSVP.';
      setRsvpFeedback({
        type: 'error',
        message: msg,
      });
      addLog('error', 'PORTAL', `[Calendar] RSVP error: ${msg}`);
    } finally {
      setIsSubmittingRsvp(false);
    }
  };

  const handleAttendeeCallsignSaved = useCallback(
    async (
      eventUid: string,
      eventType: 'campaign' | 'training',
      attendeeId: number,
      newCallsign: string,
      updatedEvent?: CalendarEventItem
    ) => {
      setEvents((prev) =>
        prev.map((ev) => {
          if (ev.uid !== eventUid) return ev;
          if (updatedEvent) return updatedEvent;
          return {
            ...ev,
            attendees: ev.attendees.map((row) =>
              row.id === attendeeId ? { ...row, flight_callsign: newCallsign } : row
            ),
            my_rsvp:
              ev.my_rsvp && ev.my_rsvp.id === attendeeId
                ? { ...ev.my_rsvp, callsign: newCallsign, flight_callsign: newCallsign }
                : ev.my_rsvp,
          };
        })
      );

      await Promise.all([
        syncCalendarEvents(),
        eventType === 'campaign' ? refreshCampaigns() : refreshTrainingSorties(),
      ]);
    },
    [refreshCampaigns, refreshTrainingSorties, syncCalendarEvents]
  );

  // Group attendees for modal roster display
  const groupedAttendees = useMemo(() => {
    if (!selectedEvent) return { bluforBySquadron: {}, opfor: [] as CalendarEventAttendee[] };

    const bluforBySquadron: Record<string, CalendarEventAttendee[]> = {};
    const opfor: CalendarEventAttendee[] = [];

    (selectedEvent.attendees || []).forEach((att) => {
      if (att.is_opfor) {
        opfor.push(att);
      } else {
        const isSupport = att.is_support || ['game_master', 'gm', 'jtac', 'atc', 'gci'].includes((att.role || '').toLowerCase());
        const sq = isSupport ? 'Command & Support Staff' : (att.squadron_name || 'Unassigned / Attached');
        if (!bluforBySquadron[sq]) {
          bluforBySquadron[sq] = [];
        }
        bluforBySquadron[sq].push(att);
      }
    });

    const sortByCallsign = (list: CalendarEventAttendee[]) =>
      [...list].sort((a, b) =>
        compareFlightCallsigns(
          a.flight_callsign || (a.id ? resolvedAttendeeCallsigns.get(a.id) : null),
          b.flight_callsign || (b.id ? resolvedAttendeeCallsigns.get(b.id) : null),
          a.role,
          b.role,
          a.callsign,
          b.callsign
        )
      );

    const sortedBlufor: Record<string, CalendarEventAttendee[]> = {};
    if (bluforBySquadron['Command & Support Staff']) {
      sortedBlufor['Command & Support Staff'] = sortByCallsign(
        bluforBySquadron['Command & Support Staff']
      );
    }
    Object.keys(bluforBySquadron).sort().forEach((key) => {
      if (key !== 'Command & Support Staff') {
        sortedBlufor[key] = sortByCallsign(bluforBySquadron[key]);
      }
    });

    return { bluforBySquadron: sortedBlufor, opfor: sortByCallsign(opfor) };
  }, [selectedEvent, resolvedAttendeeCallsigns]);

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      {/* TOP HEADER BANNER */}
      <PageHeader
        ariaLabel="Event Calendar breadcrumb"
        breadcrumbs={[
          {
            label: 'GTFO',
            icon: <House className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('home'),
          },
          {
            label: 'Event Calendar',
            icon: <CalendarBlank className="w-3.5 h-3.5" />,
            badge: stats.total,
          },
        ]}
        badges={
          stats.attendingCount > 0 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold uppercase tracking-wider tabular-nums">
              <CheckCircle weight="fill" className="w-3 h-3 text-emerald-400" />
              <span>{stats.attendingCount} Active RSVP{stats.attendingCount === 1 ? '' : 's'}</span>
            </span>
          ) : undefined
        }
        title="Taskforce Event Calendar"
        subtitle="Unified schedule for Campaign Operations, Training Sorties, and Taskforce Events. Click any item to inspect details, RSVP, or manage attendance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canCreateCalendarEvent && (
              <button
                type="button"
                onClick={() =>
                  openCalendarEventWindow({
                    mode: 'create',
                    editingEvent: null,
                    initialCategory: defaultCreateCategory,
                  })
                }
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4" weight="bold" />
                <span>{isCommunityOnlyEventCreator ? 'Create Community Event' : 'Create Event'}</span>
              </button>
            )}
            {canCreateTrainingSortie && (
              <button
                type="button"
                onClick={() =>
                  openTrainingMissionWindow({
                    mode: 'create',
                    editingSortie: null,
                    initialDate: null,
                  })
                }
                className="h-10 px-3.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <GraduationCap className="w-4 h-4" weight="bold" />
                <span>Schedule Training</span>
              </button>
            )}
            <ShareLinkButton
              target={{ type: 'calendar' }}
              label="Share Calendar"
              className="h-10"
            />
          </div>
        }
      />

      {/* CONTROLS BAR: FILTERS, VIEW MODE, & MONTH NAVIGATION */}
      <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-lg">
        {/* Left: Category Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-stone-400 mr-1 flex items-center gap-1">
            <Funnel className="w-3.5 h-3.5 text-amber-400" />
            <span>Filter:</span>
          </span>

          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 tabular-nums ${
              filterType === 'all'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
            }`}
          >
            <span>All Events</span>
            <span className="text-[11px] opacity-80">({stats.total})</span>
          </button>

          <button
            onClick={() => setFilterType('campaign')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 tabular-nums ${
              filterType === 'campaign'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                : 'bg-stone-950 text-amber-300/90 hover:bg-amber-500/10 border border-amber-500/30'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>Operation</span>
            <span className="text-[11px] opacity-80">({stats.campaignCount})</span>
          </button>

          <button
            onClick={() => setFilterType('training')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 tabular-nums ${
              filterType === 'training'
                ? 'bg-sky-500 text-stone-950 font-bold shadow-sm'
                : 'bg-stone-950 text-sky-300/90 hover:bg-sky-500/10 border border-sky-500/30'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Training</span>
            <span className="text-[11px] opacity-80">({stats.trainingCount})</span>
          </button>

          <button
            onClick={() => setFilterType('event')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 tabular-nums ${
              filterType === 'event'
                ? 'bg-violet-500 text-stone-950 font-bold shadow-sm'
                : 'bg-stone-950 text-violet-300/90 hover:bg-violet-500/10 border border-violet-500/30'
            }`}
          >
            <CalendarBlank className="w-3.5 h-3.5" />
            <span>Events</span>
            <span className="text-[11px] opacity-80">({stats.eventCount})</span>
          </button>

          <button
            onClick={() => setFilterType('attending')}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 tabular-nums ${
              filterType === 'attending'
                ? 'bg-emerald-500 text-stone-950 font-bold shadow-sm'
                : 'bg-stone-950 text-emerald-300/90 hover:bg-emerald-500/10 border border-emerald-500/30'
            }`}
          >
            <CheckCircle className="w-3.5 h-3.5" />
            <span>Attending</span>
            <span className="text-[11px] opacity-80">({stats.attendingCount})</span>
          </button>
        </div>

        {/* Right: Month Navigation & Layout Switcher */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          {/* Month Navigation */}
          <div className="flex items-center gap-1.5 bg-stone-950 p-1 rounded-xl border border-stone-800">
            <button
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg text-stone-400 hover:text-amber-300 hover:bg-stone-900 transition-colors"
              title="Previous Month"
            >
              <CaretLeft className="w-4 h-4" />
            </button>

            <button
              onClick={handleToday}
              className="px-2.5 py-1 rounded-lg text-xs font-medium text-stone-300 hover:text-amber-300 hover:bg-stone-900 transition-colors"
              title="Jump to Current Month"
            >
              Today
            </button>

            <div className="px-3 py-1 min-w-[140px] text-center font-display font-bold text-sm text-stone-100">
              {MONTH_NAMES[currentMonth - 1]} {currentYear}
            </div>

            <button
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg text-stone-400 hover:text-amber-300 hover:bg-stone-900 transition-colors"
              title="Next Month"
            >
              <CaretRight className="w-4 h-4" />
            </button>
          </div>

          {/* Grid vs Agenda Toggle */}
          <div className="flex items-center bg-stone-950 p-1 rounded-xl border border-stone-800">
            <button
              onClick={() => setLayoutMode('grid')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                layoutMode === 'grid'
                  ? 'bg-stone-800 text-amber-300 font-semibold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
              title="Monthly Calendar Grid"
            >
              <SquaresFour className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Calendar</span>
            </button>
            <button
              onClick={() => setLayoutMode('agenda')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                layoutMode === 'agenda'
                  ? 'bg-stone-800 text-amber-300 font-semibold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
              title="Agenda List View"
            >
              <ListBullets className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Agenda</span>
            </button>
          </div>

          {/* Refresh Button */}
          <button
            onClick={() => loadCalendar(currentYear, currentMonth)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-all disabled:opacity-50"
            title="Refresh Calendar Events"
          >
            <ArrowClockwise className={`w-4 h-4 ${isLoading ? 'animate-spin text-amber-400' : ''}`} />
          </button>
        </div>
      </div>

      {/* ERROR BANNER */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-300 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <WarningCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => loadCalendar(currentYear, currentMonth)}
            className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 font-semibold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* CALENDAR GRID VIEW */}
      {layoutMode === 'grid' ? (
        <div className="rounded-2xl overflow-hidden border border-stone-800 bg-stone-900/90 shadow-2xl">
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
              {/* 7-Day Weekday Header */}
              <div className="grid grid-cols-7 bg-stone-950/90 border-b border-stone-800">
                {WEEKDAYS.map((dayName) => (
                  <div
                    key={dayName}
                    className="py-2.5 px-2 text-center text-[11px] font-semibold uppercase tracking-wider text-stone-400 border-r last:border-r-0 border-stone-800/60"
                  >
                    {dayName}
                  </div>
                ))}
              </div>

              {/* Weeks Grid */}
              <div className="divide-y divide-stone-800/80">
            {calendarWeeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-cols-7 divide-x divide-stone-800/70">
                {week.map((day) => (
                  <div
                    key={day.dateKey}
                    onContextMenu={(e) => {
                      if (!hasDayContextMenuActions) return;
                      e.preventDefault();
                      const menuWidth = 240;
                      const menuHeight = 290;
                      const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
                      const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
                      setContextMenu({
                        kind: 'day',
                        x: Math.max(12, x),
                        y: Math.max(12, y),
                        dateKey: day.dateKey,
                        dateLabel: day.date.toLocaleDateString([], {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        }),
                      });
                    }}
                    className={`min-h-[104px] p-1.5 flex flex-col gap-1 transition-colors ${
                      !day.isCurrentMonth
                        ? 'bg-stone-950/60 opacity-50'
                        : day.isToday
                        ? 'bg-amber-500/5'
                        : 'bg-stone-900/40 hover:bg-stone-900/70'
                    }`}
                  >
                    {/* Day Cell Header */}
                    <div className="flex items-center justify-between px-0.5">
                      <span
                        className={`inline-flex items-center justify-center text-xs font-mono font-bold ${
                          day.isToday
                            ? 'w-5 h-5 rounded-full bg-amber-500 text-stone-950 shadow-sm shadow-amber-500/30'
                            : day.isCurrentMonth
                            ? 'text-stone-300'
                            : 'text-stone-600'
                        }`}
                      >
                        {day.dayNumber}
                      </span>

                      {day.events.length > 0 && (
                        <span className="text-[11px] font-mono text-stone-500">
                          {day.events.length}
                        </span>
                      )}
                    </div>

                    {/* Day Events Stack (Compact Single-Row Items) */}
                    <div className="flex flex-col gap-1">
                      {day.events.map((ev) => {
                        const visual = getEventVisualMeta(ev);
                        const displayLabel =
                          ev.name &&
                          !/^sortie\s+\d+$/i.test(ev.name.trim())
                            ? ev.name
                            : ev.mission_name || ev.name;
                        const hoverTooltip = [
                          `[${visual.badge}] ${ev.title || ev.name}`,
                          ev.subtitle || '',
                          `${formatLocalTime(ev.scheduled_at)} • ${ev.attendee_count} Attending`,
                          ev.is_attending
                            ? `✓ Attending (${ev.my_rsvp?.airframe_name || 'Registered'})`
                            : '',
                        ]
                          .filter(Boolean)
                          .join('\n');

                        return (
                          <button
                            key={ev.uid}
                            type="button"
                            onClick={() => setSelectedEventUid(ev.uid)}
                            onContextMenu={(e) => {
                              const canContextMenuEvent =
                                (ev.type === 'event' &&
                                  (ev.can_edit || ev.can_delete || ev.can_manage_attendance)) ||
                                (ev.type === 'training' && ev.can_edit);
                              if (canContextMenuEvent) {
                                e.preventDefault();
                                e.stopPropagation();
                                const menuWidth = 220;
                                const menuHeight = 210;
                                const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
                                const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
                                setContextMenu({
                                  kind: 'event',
                                  x: Math.max(12, x),
                                  y: Math.max(12, y),
                                  event: ev,
                                });
                              }
                            }}
                            title={hoverTooltip}
                            className={`w-full text-left px-1.5 py-1 rounded-lg border flex items-center justify-between gap-1.5 transition-all group cursor-pointer ${
                              ev.is_attending
                                ? 'bg-emerald-950/50 border-emerald-500/50 hover:border-emerald-400'
                                : ev.is_concluded
                                ? 'bg-stone-950/80 border-stone-800/90 opacity-75 hover:opacity-100 hover:border-stone-700'
                                : visual.pillBg
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <span
                                className={`px-1 py-0.2 rounded text-[11px] font-bold uppercase leading-tight shrink-0 ${visual.badgeClass}`}
                              >
                                {visual.badge}
                              </span>
                              <span className="font-display font-semibold text-xs text-stone-100 truncate group-hover:text-amber-300 transition-colors">
                                {displayLabel}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 font-mono text-[11px]">
                              {ev.is_attending && (
                                <span
                                  className="text-emerald-400 font-bold"
                                  title="You are attending"
                                >
                                  ✓
                                </span>
                              )}
                              <span className="text-stone-400">
                                {formatLocalTime(ev.scheduled_at)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ))}
              </div>
            </div>
          </div>

          {/* Calendar Legend Footer */}
          <div className="px-4 py-3 bg-stone-950/90 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <span>Operation</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                <span>Training</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-violet-400" />
                <span>Meetings / Events</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <span>Attending (Your RSVP)</span>
              </span>
            </div>
            <span className="text-xs text-stone-500">
              {hasDayContextMenuActions
                ? 'Right-click any date to schedule • Times shown in your local timezone'
                : 'Times shown in your local system timezone'}
            </span>
          </div>
        </div>
      ) : (
        /* AGENDA LIST VIEW */
        <div className="space-y-3">
          {filteredEvents.length === 0 ? (
            <div className="p-10 rounded-2xl bg-stone-900/90 border border-stone-800 text-center space-y-2">
              <CalendarBlank className="w-10 h-10 text-stone-600 mx-auto" />
              <p className="font-display font-bold text-stone-200 text-base">
                No upcoming events in this window
              </p>
              <p className="text-xs text-stone-400">
                Agenda view shows upcoming events only. Try switching the filter, navigating to a future month, or switching to Calendar view for past events.
              </p>
            </div>
          ) : (
            filteredEvents.map((ev) => {
              const isCampaign = ev.type === 'campaign';
              const visual = getEventVisualMeta(ev);
              return (
                <div
                  key={ev.uid}
                  onClick={() => setSelectedEventUid(ev.uid)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${
                    ev.is_attending
                      ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400'
                      : 'bg-stone-900/90 border-stone-800 hover:border-amber-500/40'
                  }`}
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <div
                      className={`w-12 h-12 rounded-2xl border flex flex-col items-center justify-center shrink-0 ${visual.agendaBoxClass}`}
                    >
                      {isCampaign ? (
                        <Crosshair className="w-5 h-5" />
                      ) : ev.type === 'training' ? (
                        <GraduationCap className="w-5 h-5" />
                      ) : (
                        <CalendarBlank className="w-5 h-5" />
                      )}
                      <span className="text-[11px] font-bold uppercase leading-none mt-0.5">
                        {visual.badge}
                      </span>
                    </div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-300 transition-colors">
                          {ev.title}
                        </h3>
                        {ev.is_attending && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                            ✓ Attending
                            {ev.my_rsvp?.airframe_name
                              ? ` • ${ev.my_rsvp.airframe_name} (${ev.my_rsvp.role_label})`
                              : ''}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-stone-400">{ev.subtitle}</p>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-stone-400 pt-1">
                        <span className="flex items-center gap-1 font-mono text-stone-300">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          <span>
                            {formatFullDateTime(ev.scheduled_at)}
                          </span>
                        </span>
                        {ev.theatre && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-stone-500" />
                            <span>{ev.theatre}</span>
                          </span>
                        )}
                        <span className="flex items-center gap-1 tabular-nums">
                          <Users className="w-3.5 h-3.5 text-stone-500" />
                          <span>{ev.attendee_count} Attending</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <span className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs font-medium text-amber-300 group-hover:border-amber-500/40">
                      Inspect &amp; RSVP &rarr;
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* UPCOMING ACTIVE SORTIES STRIP */}
      {upcomingEvents.length > 0 && layoutMode === 'grid' && (
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base text-stone-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>Upcoming Active Sorties</span>
            </h2>
            <span className="text-xs text-stone-400">
              Click any card to RSVP or inspect roster
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {upcomingEvents.slice(0, 6).map((ev) => {
              const visual = getEventVisualMeta(ev);
              return (
                <div
                  key={ev.uid}
                  onClick={() => setSelectedEventUid(ev.uid)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 group ${
                    ev.is_attending
                      ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400'
                      : 'bg-stone-900/90 border-stone-800 hover:border-amber-500/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider ${visual.badgeClass}`}
                    >
                      {visual.label}
                    </span>
                    <span className="text-xs tabular-nums text-stone-400">
                      {ev.attendee_count}{' '}
                      {ev.type === 'event'
                        ? ev.attendee_count === 1
                          ? 'Member'
                          : 'Members'
                        : ev.attendee_count === 1
                          ? 'Pilot'
                          : 'Pilots'}
                    </span>
                  </div>

                  <div>
                    <h3 className="font-display font-bold text-stone-100 text-sm group-hover:text-amber-300 transition-colors truncate">
                      {ev.name}
                    </h3>
                    <p className="text-xs text-stone-400 truncate mt-0.5">{ev.subtitle}</p>
                  </div>

                  <div className="pt-2 border-t border-stone-800/80 flex items-center justify-between text-xs">
                    <span className="font-mono text-stone-300">
                      {formatFullDateTime(ev.scheduled_at)}
                    </span>
                    {ev.is_attending ? (
                      <span className="text-emerald-400 font-semibold">✓ Attending</span>
                    ) : (
                      <span className="text-amber-400 font-medium">Details &rarr;</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* EVENT DETAILS & RSVP MODAL */}
      {selectedEvent &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 !m-0 w-screen h-screen z-[1400] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-md animate-in fade-in duration-150"
            onClick={(e) => e.stopPropagation()}
          >
          <div
            className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-3xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-5 sm:p-6 bg-stone-950/90 border-b border-stone-800 flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const visual = getEventVisualMeta(selectedEvent);
                    return (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider ${visual.badgeClass}`}
                      >
                        {selectedEvent.type === 'campaign' ? (
                          <Crosshair className="w-3 h-3" />
                        ) : selectedEvent.type === 'training' ? (
                          <GraduationCap className="w-3 h-3" />
                        ) : (
                          <CalendarBlank className="w-3 h-3" />
                        )}
                        <span>{visual.label}</span>
                      </span>
                    );
                  })()}

                  {typeof selectedEvent.xp_reward === 'number' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35 tabular-nums">
                      <Sparkle className="w-3 h-3" weight="fill" />
                      <span>
                        {selectedEvent.xp_reward === 0
                          ? '0 XP'
                          : `${selectedEvent.xp_reward.toLocaleString()} XP`}
                      </span>
                    </span>
                  )}

                  {selectedEvent.recurrence_group_id && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-stone-800 text-stone-300 border border-stone-700">
                      <Repeat className="w-3 h-3 text-amber-400" />
                      <span>Recurring</span>
                    </span>
                  )}

                  {selectedEvent.has_aar ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      AAR Filed
                    </span>
                  ) : selectedEvent.is_concluded ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-stone-800 text-stone-400 border border-stone-700">
                      Concluded
                    </span>
                  ) : selectedEvent.is_signup_open ? (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Sign-up Open
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider bg-red-500/20 text-red-300 border border-red-500/40">
                      Sign-up Cut-off Passed
                    </span>
                  )}

                  {selectedEvent.is_attending && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500 text-stone-950">
                      ✓ You Are Attending
                    </span>
                  )}
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-bold text-stone-100 leading-tight">
                  {selectedEvent.title}
                </h2>
                {selectedEvent.subtitle && (
                  <p className="text-xs sm:text-sm text-stone-400">
                    {selectedEvent.subtitle}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <ShareLinkButton
                  target={{ type: 'calendar', eventUid: selectedEvent.uid }}
                  label="Share"
                  size="sm"
                />
                {selectedEvent.type === 'event' && selectedEvent.can_edit && (
                  <button
                    type="button"
                    onClick={() =>
                      openCalendarEventWindow({ mode: 'edit', editingEvent: selectedEvent })
                    }
                    className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                    title="Edit Event"
                  >
                    <PencilSimple className="w-4 h-4" />
                  </button>
                )}
                {selectedEvent.type === 'training' && selectedEvent.can_edit && (
                  <button
                    type="button"
                    onClick={() =>
                      openTrainingMissionWindow({ mode: 'edit', editingSortie: selectedEvent })
                    }
                    className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                    title="Edit Training Mission"
                  >
                    <PencilSimple className="w-4 h-4" />
                  </button>
                )}
                {selectedEvent.type === 'event' && selectedEvent.can_delete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteEvent((prev) => !prev)}
                    className="p-2 rounded-xl bg-stone-900 hover:bg-red-500/15 border border-stone-800 hover:border-red-500/40 text-stone-300 hover:text-red-300 transition-colors cursor-pointer"
                    title="Delete Event"
                  >
                    <Trash className="w-4 h-4" />
                  </button>
                )}
                {selectedEvent.type === 'campaign' && selectedEvent.mission_id && (
                  <button
                    type="button"
                    onClick={() => {
                      const missionId = selectedEvent.mission_id!;
                      const campaignId = selectedEvent.campaign_id ?? null;
                      setSelectedEventUid(null);
                      openCampaignMissionModal(campaignId, missionId);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Jump to full Campaign Mission Briefing, Objectives & AAR"
                  >
                    <Target weight="duotone" className="w-4 h-4" />
                    <span>Mission Briefing</span>
                  </button>
                )}

                <button
                  onClick={handleCloseEventModal}
                  className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 border border-stone-800 transition-colors shrink-0"
                  title={calendarReturnContext ? 'Return to previous view' : 'Close'}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Scrollable Modal Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1">
              {selectedEvent.type === 'event' && selectedEvent.hero_image_url && (
                selectedEvent.hero_image_mode === 'custom' ? (
                  <div className="relative rounded-2xl overflow-hidden border border-stone-800/90 bg-stone-950 aspect-[5/2] max-h-56 w-full">
                    <img
                      src={selectedEvent.hero_image_url}
                      alt={selectedEvent.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-transparent to-transparent pointer-events-none" />
                  </div>
                ) : (
                  <div className="relative rounded-2xl overflow-hidden border border-stone-800/90 bg-gradient-to-br from-stone-950 via-stone-900 to-amber-950/25 h-28 sm:h-32 flex items-center justify-center p-4">
                    <img
                      src={selectedEvent.hero_image_url}
                      onError={(e) => {
                        e.currentTarget.src = '/GTFO-Logo.png';
                      }}
                      alt={selectedEvent.title}
                      className="max-h-full max-w-full object-contain drop-shadow-lg"
                    />
                  </div>
                )
              )}

              {selectedEvent.type === 'event' && confirmDeleteEvent && (
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/40 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-red-200">
                    <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                    <span>
                      Delete <strong>{selectedEvent.title}</strong> and remove its Discord Scheduled Event?
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isDeletingEvent}
                      onClick={() => setConfirmDeleteEvent(false)}
                      className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingEvent}
                      onClick={async () => {
                        setIsDeletingEvent(true);
                        try {
                          await deleteCalendarEvent(
                            settings.memberPortalApiUrl,
                            selectedEvent.id,
                            'single',
                            userSession?.accessToken
                          );
                          setConfirmDeleteEvent(false);
                          setSelectedEventUid(null);
                          await Promise.all([
                            loadCalendar(currentYear, currentMonth, true),
                            syncCalendarEvents(),
                          ]);
                        } catch (err) {
                          setRsvpFeedback({
                            type: 'error',
                            message:
                              err instanceof Error ? err.message : 'Failed to delete event.',
                          });
                        } finally {
                          setIsDeletingEvent(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-red-500 hover:bg-red-400 text-stone-950 font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isDeletingEvent ? 'Deleting...' : 'Delete Event'}
                    </button>
                    {selectedEvent.recurrence_group_id && (
                      <button
                        type="button"
                        disabled={isDeletingEvent}
                        onClick={async () => {
                          setIsDeletingEvent(true);
                          try {
                            await deleteCalendarEvent(
                              settings.memberPortalApiUrl,
                              selectedEvent.id,
                              'future',
                              userSession?.accessToken
                            );
                            setConfirmDeleteEvent(false);
                            setSelectedEventUid(null);
                            await Promise.all([
                              loadCalendar(currentYear, currentMonth, true),
                              syncCalendarEvents(),
                            ]);
                          } catch (err) {
                            setRsvpFeedback({
                              type: 'error',
                              message:
                                err instanceof Error
                                  ? err.message
                                  : 'Failed to delete recurring series.',
                            });
                          } finally {
                            setIsDeletingEvent(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        Delete This &amp; Future
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Key Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800/90">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-400 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Scheduled Time</span>
                  </div>
                  <div className="text-xs font-semibold text-stone-100 mt-1">
                    {formatFullDateTime(selectedEvent.scheduled_at)}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800/90">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-400 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-stone-400" />
                    <span>Sign-up Cut-off</span>
                  </div>
                  <div className="text-xs font-semibold text-stone-100 mt-1">
                    {selectedEvent.signup_cutoff_at
                      ? formatFullDateTime(selectedEvent.signup_cutoff_at)
                      : 'No Cut-off (Open)'}
                  </div>
                  <div className="text-xs text-stone-400 mt-0.5">
                    {selectedEvent.is_signup_open ? 'Registrations Active' : 'Locked'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800/90">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-400 flex items-center gap-1.5">
                    <GlobeHemisphereWest className="w-3.5 h-3.5 text-sky-400" />
                    <span>{selectedEvent.type === 'event' ? 'Location / Channel' : 'Theatre & Server'}</span>
                  </div>
                  {selectedEvent.type === 'event' ? (
                    <>
                      <div className="text-xs font-semibold text-stone-100 mt-1 truncate">
                        {selectedEvent.location || 'GTFO Discord'}
                      </div>
                      <div className="text-xs text-stone-400 mt-0.5 truncate">
                        {selectedEvent.creator_name
                          ? `Host: ${selectedEvent.creator_name}`
                          : 'Taskforce Event'}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-stone-100 mt-1 truncate">
                        {selectedEvent.theatre || 'Standard Theatre'}
                      </div>
                      <div className="text-xs text-stone-400 mt-0.5 truncate">
                        {selectedEvent.server || 'GTFO Dedicated Server'}
                      </div>
                    </>
                  )}
                </div>

                <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800/90">
                  <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span>
                      {selectedEvent.has_aar || (selectedEvent.type === 'event' && selectedEvent.is_concluded)
                        ? 'Attendance'
                        : 'Confirmed Roster'}
                    </span>
                  </div>
                  <div className="text-base font-display font-bold tabular-nums text-emerald-400 mt-1">
                    {selectedEvent.has_aar || (selectedEvent.type === 'event' && selectedEvent.is_concluded)
                      ? `${selectedEvent.attendees.filter((a) => a.is_present === true).length} Attended / ${
                          selectedEvent.attendees.filter((a) => a.is_present === false).length
                        } Absent`
                      : `${selectedEvent.attendee_count} Attending`}
                  </div>
                  {selectedEvent.type === 'campaign' && selectedEvent.allow_opfor && (
                    <div className="text-xs font-mono text-red-400 mt-0.5">
                      OPFOR Enabled ({selectedEvent.opfor_count || 0}/{selectedEvent.opfor_slots || '∞'})
                    </div>
                  )}
                </div>
              </div>

              {/* Briefing / Notes Section */}
              {selectedEvent.notes && (
                <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Note className="w-4 h-4" />
                    <span>Sortie Briefing &amp; Syllabus Notes</span>
                  </div>
                  <MarkdownViewer content={selectedEvent.notes} compact />
                </div>
              )}

              {/* AAR Summary (For concluded Sorties with AAR) */}
              {selectedEvent.has_aar && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-semibold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Sword className="w-4 h-4 text-amber-400" />
                        <span>{selectedEvent.type === 'training' ? 'Training Debrief & Attendance Record' : 'After Action Report (AAR)'}</span>
                      </span>
                      {selectedEvent.attendees.some((a) => a.is_augmentee) && (
                        <span className="px-2 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 text-[11px] font-semibold">
                          {selectedEvent.attendees.filter((a) => a.is_augmentee).length}{' '}
                          Augmentee
                          {selectedEvent.attendees.filter((a) => a.is_augmentee).length === 1
                            ? ''
                            : 's'}
                        </span>
                      )}
                    </div>
                    {selectedEvent.type === 'campaign' ? (
                      <div className="flex items-center gap-3 text-xs tabular-nums">
                        <span className="text-red-300">
                          Friendly Losses: <strong className="font-mono">{selectedEvent.our_losses ?? 0}</strong>
                        </span>
                        <span className="text-emerald-300">
                          Enemy Losses: <strong className="font-mono">{selectedEvent.enemy_losses ?? 0}</strong>
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs tabular-nums text-emerald-400">
                        {selectedEvent.attendees.filter((a) => a.is_present === true).length} Pilots Attended
                        {(selectedEvent.xp_reward ?? 100) > 0
                          ? ` (+${selectedEvent.xp_reward ?? 100} XP)`
                          : ''}
                      </div>
                    )}
                  </div>
                  {selectedEvent.aar_notes && (
                    <MarkdownViewer content={selectedEvent.aar_notes} compact />
                  )}
                </div>
              )}

              {/* NON-SORTIE EVENT ATTENDANCE WORKBENCH (No AAR Required) */}
              {selectedEvent.type === 'event' && selectedEvent.can_manage_attendance && (
                <CalendarEventAttendancePanel
                  event={selectedEvent}
                  portalBaseUrl={settings.memberPortalApiUrl}
                  accessToken={userSession?.accessToken}
                  onUpdated={async (updatedEvent) => {
                    setEvents((prev) =>
                      prev.map((item) =>
                        item.uid === updatedEvent.uid ? updatedEvent : item
                      )
                    );
                    await Promise.all([syncCalendarEvents(), syncMemberPortal()]);
                  }}
                />
              )}

              {/* AAR & ATTENDANCE COMPLETION WORKBENCH (Campaign & Training) */}
              {selectedEvent.type !== 'event' && selectedEvent.can_complete && (
                <SortieAarWorkbench
                  event={selectedEvent}
                  onCompleted={async (updatedEvent) => {
                    if (updatedEvent) {
                      setEvents((prev) =>
                        prev.map((item) =>
                          item.uid === updatedEvent.uid ? updatedEvent : item
                        )
                      );
                    }
                    if (selectedEvent.type === 'campaign') {
                      await Promise.all([refreshCampaigns(), syncMemberPortal()]);
                    } else {
                      await Promise.all([
                        refreshTrainingSorties(),
                        refreshTrainingMaps(),
                        syncMemberPortal(),
                      ]);
                    }
                  }}
                />
              )}

              {/* INTERACTIVE RSVP WORKBENCH */}
              {!selectedEvent.is_concluded && selectedEvent.type === 'event' ? (
                <div className="p-5 rounded-2xl bg-stone-950 border border-stone-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-800">
                    <div>
                      <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-amber-400" />
                        <span>
                          {selectedEvent.is_attending ? 'Your Event RSVP' : 'RSVP to This Event'}
                        </span>
                      </h3>
                      <p className="text-xs text-stone-400 mt-0.5">
                        Confirm your attendance so leadership can track headcount and distribute{' '}
                        {typeof selectedEvent.xp_reward === 'number' && selectedEvent.xp_reward > 0
                          ? `${selectedEvent.xp_reward.toLocaleString()} XP`
                          : 'attendance credit'}
                        .
                      </p>
                    </div>
                    {selectedEvent.is_attending && (
                      <span className="px-3 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                        ✓ Registered
                      </span>
                    )}
                  </div>

                  {rsvpFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                        rsvpFeedback.type === 'success'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-red-500/15 border-red-500/40 text-red-300'
                      }`}
                    >
                      {rsvpFeedback.type === 'success' ? (
                        <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                      )}
                      <span>{rsvpFeedback.message}</span>
                    </div>
                  )}

                  {!selectedEvent.is_signup_open && !selectedEvent.is_attending ? (
                    <div className="p-3.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-400 flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-red-400 shrink-0" />
                      <span>The RSVP cut-off for this event has passed.</span>
                    </div>
                  ) : !canRsvpSelectedEvent ? (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        {selectedEvent.rsvp_ineligibility_reason ||
                          'Community Member or CORE Member role is required to RSVP for events.'}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {selectedEvent.is_signup_open && (
                        <div className="space-y-1.5">
                          <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                            Optional Note / Remarks
                          </label>
                          <input
                            type="text"
                            value={rsvpNotes}
                            onChange={(e) => setRsvpNotes(e.target.value)}
                            maxLength={500}
                            placeholder="e.g. Will join 10 minutes late, bringing agenda item..."
                            className="w-full px-3.5 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-3">
                        {selectedEvent.is_attending && (
                          <button
                            type="button"
                            disabled={isSubmittingRsvp}
                            onClick={() => handleSubmitRsvp('cancel')}
                            className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-semibold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                            <span>Cancel RSVP</span>
                          </button>
                        )}
                        {selectedEvent.is_signup_open && (
                          <button
                            type="button"
                            disabled={isSubmittingRsvp}
                            onClick={() => handleSubmitRsvp('attend')}
                            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle weight="bold" className="w-4 h-4" />
                            <span>
                              {isSubmittingRsvp
                                ? 'Saving RSVP...'
                                : selectedEvent.is_attending
                                  ? 'Update RSVP'
                                  : 'Confirm RSVP'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : !selectedEvent.is_concluded && (
                <div className="p-5 rounded-2xl bg-stone-950 border border-stone-800 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-800">
                    <div>
                      <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                        <UserCheck className="w-4 h-4 text-amber-400" />
                        <span>
                          {selectedEvent.is_attending
                            ? 'Update or Manage Your Sortie RSVP'
                            : 'Register Your Sortie RSVP'}
                        </span>
                      </h3>
                      <p className="text-xs text-stone-400 mt-0.5">
                        {selectedEvent.type === 'campaign'
                          ? 'Select a qualified aircraft and crew position for this Operation.'
                          : 'Select a qualified aircraft or choose any new aircraft to enroll as In Training (Student).'}
                      </p>
                    </div>

                    {selectedEvent.is_attending && selectedEvent.my_rsvp && (
                      <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">
                        Current:{' '}
                        <strong className="font-mono">
                          {selectedEvent.my_rsvp.flight_callsign ||
                            selectedEvent.my_rsvp.callsign ||
                            rsvpCallsign ||
                            selectedEvent.my_rsvp.airframe_name}
                        </strong>
                        {selectedEvent.my_rsvp.flight_callsign ||
                        selectedEvent.my_rsvp.callsign ||
                        rsvpCallsign ? (
                          <span>
                            {' '}
                            • {selectedEvent.my_rsvp.airframe_name} (
                            {selectedEvent.my_rsvp.role_label})
                          </span>
                        ) : (
                          <span> ({selectedEvent.my_rsvp.role_label})</span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Feedback Alert */}
                  {rsvpFeedback && (
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                        rsvpFeedback.type === 'success'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          : 'bg-red-500/15 border-red-500/40 text-red-300'
                      }`}
                    >
                      {rsvpFeedback.type === 'success' ? (
                        <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                      )}
                      <span>{rsvpFeedback.message}</span>
                    </div>
                  )}

                  {!selectedEvent.is_signup_open && !selectedEvent.is_attending ? (
                    <div className="p-3.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-400 flex items-center gap-2.5">
                      <Lock className="w-4 h-4 text-red-400 shrink-0" />
                      <span>
                        The sign-up cut-off for this sortie has passed. Contact S2/S3 command on Discord for late slot changes.
                      </span>
                    </div>
                  ) : selectedEvent.is_signup_open && !canRsvpSelectedEvent ? (
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2.5">
                        <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          {selectedEvent.rsvp_ineligibility_reason ||
                            (selectedEvent.type === 'campaign'
                              ? !isCoreMember
                                ? 'CORE Member role is required to RSVP for Campaign Sorties.'
                                : 'You require a Qualified aircraft (Pilot or Crew) or an eligible Support qualification (SUP-ATC, SUP-JTAC, SUP-GCI, or Game Master) with an open slot on this sortie.'
                              : !hasBasicMembership
                              ? 'Community Member or CORE Member role is required to RSVP for Training Sorties.'
                              : 'No aircraft are available in the taskforce catalog for Training Sorties.')}
                        </span>
                      </div>
                      {selectedEvent.is_attending && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={isSubmittingRsvp}
                            onClick={() => handleSubmitRsvp('cancel')}
                            className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-semibold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
                          >
                            <Trash className="w-3.5 h-3.5" />
                            <span>Cancel RSVP</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Slot Category Selector: Flight Slot vs Support Slot */}
                      {supportRoleOptions.length > 0 && selectedEvent.is_signup_open && (
                        <div className="flex items-center gap-2 p-1 rounded-xl bg-stone-900 border border-stone-800 text-xs font-medium">
                          {availableAirframesForSelectedEvent.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setRsvpCategory('flight');
                                const primaryAf =
                                  availableAirframesForSelectedEvent.find((a) => a.is_primary) ||
                                  availableAirframesForSelectedEvent[0];
                                setRsvpAirframeId(primaryAf ? primaryAf.id : '');
                                setRsvpRole(primaryAf?.allowed_roles?.[0]?.value || '');
                              }}
                              className={`flex-1 py-1.5 px-3 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all ${
                                rsvpCategory === 'flight'
                                  ? 'bg-amber-500 text-stone-950 shadow-sm'
                                  : 'text-stone-400 hover:text-stone-200'
                              }`}
                            >
                              <AirplaneTilt className="w-3.5 h-3.5" />
                              <span>Flight Slot (Aircraft)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRsvpCategory('support');
                              const firstEligible =
                                supportRoleOptions.find((o) => o.eligible && (o.available || o.active)) ||
                                supportRoleOptions[0];
                              setRsvpRole(firstEligible?.value || 'game_master');
                              setRsvpAirframeId('');
                              setRsvpCallsign(firstEligible?.label || 'Game Master');
                            }}
                            className={`flex-1 py-1.5 px-3 rounded-lg font-bold flex items-center justify-center gap-1.5 transition-all ${
                              rsvpCategory === 'support'
                                ? 'bg-amber-500 text-stone-950 shadow-sm'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            <Radio className="w-3.5 h-3.5" />
                            <span>Support Slot (GM / JTAC / ATC / GCI)</span>
                          </button>
                        </div>
                      )}

                      {/* Support Slot Form */}
                      {rsvpCategory === 'support' && selectedEvent.is_signup_open ? (
                        <div className="space-y-4">
                          <div className="space-y-2">
                            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                              Select Support Role Slot
                            </label>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {supportRoleOptions.map((opt) => {
                                const isSelected = rsvpRole.toLowerCase() === opt.value.toLowerCase();
                                const isFull = !opt.available && !opt.active;
                                const isLocked = !opt.eligible;
                                const isDisabled = isFull || isLocked;

                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => {
                                      setRsvpRole(opt.value);
                                      setRsvpCallsign(opt.label);
                                    }}
                                    className={`p-3 rounded-xl border text-left transition-all ${
                                      isSelected
                                        ? 'bg-amber-500/15 border-amber-500 text-amber-200 ring-1 ring-amber-500/50'
                                        : isDisabled
                                        ? 'bg-stone-950/40 border-stone-800/40 text-stone-600 cursor-not-allowed opacity-60'
                                        : 'bg-stone-900/60 border-stone-800 text-stone-300 hover:border-stone-700'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                      <span className="font-semibold text-xs text-stone-100">{opt.label}</span>
                                      <span className={`text-[11px] font-mono px-1.5 py-0.5 rounded border ${
                                        isSelected ? 'bg-amber-500/20 border-amber-500/40 text-amber-300' : 'bg-stone-800 border-stone-700 text-stone-400'
                                      }`}>
                                        {opt.occupiedSlots} / {opt.totalSlots} Slots
                                      </span>
                                    </div>
                                    <div className="text-xs">
                                      {isLocked ? (
                                        <span className="text-rose-400/80 flex items-center gap-1">
                                          <Lock className="w-3 h-3" /> Locked &bull; {opt.lockHint}
                                        </span>
                                      ) : isFull ? (
                                        <span className="text-stone-500">All slots filled</span>
                                      ) : (
                                        <span className="text-emerald-400/80">Available &bull; Qualified</span>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="p-3.5 rounded-xl bg-stone-900/70 border border-stone-800 space-y-2">
                            <label className="block text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                              Tactical Callsign / Callsign Identifier
                            </label>
                            <input
                              type="text"
                              value={rsvpCallsign}
                              onChange={(e) => setRsvpCallsign(e.target.value)}
                              placeholder="e.g. Game Master, Overlord, Magic, etc."
                              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs sm:text-sm text-stone-100 font-mono focus:outline-none focus:border-amber-500"
                            />
                            <p className="text-xs text-stone-400">
                              Support slots do not require a qualified airframe. You will receive full attendance credit and service record entry upon sortie debrief.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <>
                      {selectedEvent.is_signup_open && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {/* Aircraft Selector */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                              Select Aircraft
                            </label>
                            <select
                              value={rsvpAirframeId}
                              onChange={(e) =>
                                handleAirframeChange(
                                  e.target.value ? Number(e.target.value) : ''
                                )
                              }
                              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs sm:text-sm text-stone-100 focus:outline-none focus:border-amber-500"
                            >
                              <option value="">-- Choose Aircraft --</option>
                              {availableAirframesForSelectedEvent.map((af) => (
                                <option key={af.id} value={af.id}>
                                  {af.name}
                                  {af.is_primary ? ' ★ (Primary)' : ''}
                                  {af.status === 'new_training'
                                    ? ' [Start Training]'
                                    : af.status === 'in_training'
                                    ? ' [In Training]'
                                    : ''}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Role Selector */}
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                              Flight Position / Role
                            </label>
                            <select
                              value={rsvpRole}
                              onChange={(e) => setRsvpRole(e.target.value)}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs sm:text-sm text-stone-100 focus:outline-none focus:border-amber-500"
                            >
                              {availableRolesForSelectedAirframe.map((roleOpt) => (
                                <option key={roleOpt.value} value={roleOpt.value}>
                                  {roleOpt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Flight Callsign Selector & Pre-Assigned Numbering */}
                      {selectedEvent.is_signup_open && (
                        <div className="p-3.5 rounded-xl bg-stone-900/70 border border-stone-800 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="block text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
                              Flight Callsign &amp; Element Number
                            </label>
                            <span className="text-xs text-stone-400">
                              Auto-assigned next open slot (1-1 &rarr; 1-4, then 2-1...) &bull; Editable
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            {/* Authorized Squadron Callsign */}
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-400">
                                Authorized Callsign
                              </label>
                              <select
                                value={
                                  authorizedCallsignsForSelectedAirframe.some(
                                    (c) =>
                                      c.callsign.toLowerCase() ===
                                      parsedRsvpCallsign.prefix.toLowerCase()
                                  )
                                    ? authorizedCallsignsForSelectedAirframe.find(
                                        (c) =>
                                          c.callsign.toLowerCase() ===
                                          parsedRsvpCallsign.prefix.toLowerCase()
                                      )?.callsign || ''
                                    : authorizedCallsignsForSelectedAirframe[0]
                                        ?.callsign || ''
                                }
                                onChange={(e) =>
                                  handleCallsignPrefixChange(e.target.value)
                                }
                                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                              >
                                {authorizedCallsignsForSelectedAirframe.map(
                                  (csOpt) => (
                                    <option
                                      key={csOpt.callsign}
                                      value={csOpt.callsign}
                                    >
                                      {csOpt.label || csOpt.callsign}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>

                            {/* Flight & Element Slot (1-1..1-4, 2-1..2-4, etc.) */}
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-400">
                                Flight &amp; Position
                              </label>
                              <select
                                value={`${parsedRsvpCallsign.flight}-${parsedRsvpCallsign.pos}`}
                                onChange={(e) => {
                                  const [fStr, pStr] =
                                    e.target.value.split('-');
                                  const fNum = parseInt(fStr || '1', 10);
                                  const pNum = parseInt(pStr || '1', 10);
                                  handleCallsignNumberChange(
                                    Number.isFinite(fNum) ? fNum : 1,
                                    Number.isFinite(pNum) ? pNum : 1
                                  );
                                }}
                                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500"
                              >
                                {[1, 2, 3, 4, 5, 6].map((flightNum) => (
                                  <optgroup
                                    key={`flight-${flightNum}`}
                                    label={`${parsedRsvpCallsign.prefix || 'Flight'} ${flightNum}`}
                                  >
                                    {[1, 2, 3, 4].map((posNum) => {
                                      const slotKey = `${flightNum}-${posNum}`;
                                      const takenBy =
                                        takenSlotsForCurrentPrefix.get(slotKey);
                                      const posLabel =
                                        posNum === 1
                                          ? 'Flight Lead'
                                          : posNum === 2
                                          ? 'Element 1 Wing'
                                          : posNum === 3
                                          ? 'Element 2 Lead'
                                          : 'Element 2 Wing';
                                      return (
                                        <option key={slotKey} value={slotKey}>
                                          {parsedRsvpCallsign.prefix}{' '}
                                          {slotKey} ({posLabel})
                                          {takenBy
                                            ? ` — Taken: ${takenBy}`
                                            : ''}
                                        </option>
                                      );
                                    })}
                                  </optgroup>
                                ))}
                              </select>
                            </div>

                            {/* Direct Custom / Override Callsign Input */}
                            <div className="space-y-1">
                              <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-400">
                                Assigned Callsign (Editable)
                              </label>
                              <input
                                type="text"
                                value={rsvpCallsign}
                                onChange={(e) =>
                                  setRsvpCallsign(e.target.value)
                                }
                                maxLength={64}
                                placeholder="e.g. Dagger 1-1"
                                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-amber-500/40 text-xs font-mono font-bold text-amber-300 placeholder:text-stone-500 focus:outline-none focus:border-amber-400"
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Optional Faction Selector for OPFOR-eligible Campaign Sorties */}
                      {selectedEvent.is_signup_open &&
                        selectedEvent.type === 'campaign' &&
                        selectedEvent.is_opfor_eligible &&
                        availableAirframesForSelectedEvent.length > 0 && (
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                              Force Assignment (OPFOR Squadron)
                            </label>
                            <div className="grid grid-cols-2 gap-3">
                              <button
                                type="button"
                                onClick={() => handleSideChange('blufor')}
                                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                                  rsvpSide === 'blufor'
                                    ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                }`}
                              >
                                BLUFOR (Taskforce)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSideChange('opfor')}
                                className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all ${
                                  rsvpSide === 'opfor'
                                    ? 'bg-red-500/20 border-red-500 text-red-300'
                                    : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                                }`}
                              >
                                OPFOR (Red Air Aggressor)
                              </button>
                            </div>
                          </div>
                        )}

                      {/* Optional Notes for Training Sorties */}
                      {selectedEvent.is_signup_open &&
                        selectedEvent.type === 'training' && (
                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                              Training Objectives / Remarks (Optional)
                            </label>
                            <input
                              type="text"
                              value={rsvpNotes}
                              onChange={(e) => setRsvpNotes(e.target.value)}
                              maxLength={500}
                              placeholder="e.g. Working on Case III recoveries, AAR proficiency, or TQC checkride..."
                              className="w-full px-3.5 py-2 rounded-xl bg-stone-900 border border-stone-800 text-xs sm:text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-sky-500"
                            />
                          </div>
                        )}
                      </>
                    )}

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
                        {selectedEvent.is_attending && (
                          <button
                            type="button"
                            disabled={isSubmittingRsvp}
                            onClick={() => handleSubmitRsvp('cancel')}
                            className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 font-semibold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50"
                          >
                            <Trash className="w-3.5 h-3.5" />
                            <span>Cancel RSVP</span>
                          </button>
                        )}

                        {selectedEvent.is_signup_open && (
                          <button
                            type="button"
                            disabled={
                              isSubmittingRsvp ||
                              (!isSupportRole && (!rsvpAirframeId || !rsvpRole || availableRolesForSelectedAirframe.length === 0)) ||
                              (isSupportRole && !supportRoleOptions.some((o) => o.value.toLowerCase() === rsvpRole.toLowerCase() && o.eligible && (o.available || o.active)))
                            }
                            onClick={() => handleSubmitRsvp('attend')}
                            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-2 transition-all shadow-md shadow-amber-500/20 disabled:opacity-50"
                          >
                            <CheckCircle weight="bold" className="w-4 h-4" />
                            <span>
                              {isSubmittingRsvp
                                ? 'Saving RSVP...'
                                : selectedEvent.is_attending
                                ? 'Update RSVP'
                                : 'Confirm RSVP'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* REGISTERED PILOTS & AIRCREW ROSTER */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                    <Users className="w-4 h-4 text-amber-400" />
                    <span>
                      {selectedEvent.type === 'event'
                        ? selectedEvent.is_concluded
                          ? `Attendance (${selectedEvent.attendees.filter((a) => a.is_present === true).length} Attended / ${selectedEvent.attendees.filter((a) => a.is_present === false).length} Absent)`
                          : `Registered Attendees (${selectedEvent.attendee_count})`
                        : selectedEvent.has_aar
                          ? `Flight Attendance (${selectedEvent.attendees.filter((a) => a.is_present === true).length} Attended / ${selectedEvent.attendees.filter((a) => a.is_present === false).length} Absent)`
                          : `Registered Flight Roster (${selectedEvent.attendee_count})`}
                    </span>
                  </h3>
                </div>

                {selectedEvent.attendees.length === 0 ? (
                  <div className="p-6 rounded-2xl bg-stone-950/60 border border-stone-800/80 text-center text-xs text-stone-400">
                    No pilots or aircrew have registered for this sortie yet. Be the first to RSVP above!
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* BLUFOR Squadrons */}
                    {Object.entries(groupedAttendees.bluforBySquadron).map(
                      ([squadronName, list]) => (
                        <div
                          key={squadronName}
                          className="rounded-2xl bg-stone-950/80 border border-stone-800 overflow-hidden"
                        >
                          <div className="px-4 py-2 bg-stone-900/90 border-b border-stone-800 flex items-center justify-between text-xs">
                            <span className="font-semibold text-amber-300">
                              {squadronName}
                            </span>
                            <span className="tabular-nums text-stone-400">
                              {selectedEvent.has_aar
                                ? `${list.filter((a) => a.is_present === true).length} Attended / ${list.filter((a) => a.is_present === false).length} Absent`
                                : `${list.length} Member${list.length === 1 ? '' : 's'}`}
                            </span>
                          </div>
                          <div className="divide-y divide-stone-800/60">
                            {list.map((att, idx) => {
                              const resolvedFlightCs =
                                att.flight_callsign ||
                                (att.id
                                  ? resolvedAttendeeCallsigns.get(att.id)
                                  : undefined);
                              const isAbsent =
                                (selectedEvent.has_aar ||
                                  (selectedEvent.type === 'event' && selectedEvent.is_concluded)) &&
                                att.is_present === false;
                              return (
                                <div
                                  key={`${att.callsign}-${idx}`}
                                  className={`px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition-colors ${
                                    isAbsent ? 'bg-stone-950/40 opacity-70' : ''
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center gap-2">
                                    {selectedEvent.type === 'event' ? (
                                      <Users className={`w-4 h-4 shrink-0 ${isAbsent ? 'text-stone-600' : 'text-violet-400'}`} />
                                    ) : att.is_support || ['game_master', 'gm', 'jtac', 'atc', 'gci'].includes((att.role || '').toLowerCase()) ? (
                                      <Radio className={`w-4 h-4 shrink-0 ${isAbsent ? 'text-stone-600' : 'text-amber-400'}`} />
                                    ) : (
                                      <AirplaneTilt className={`w-4 h-4 shrink-0 ${isAbsent ? 'text-stone-600' : 'text-stone-400'}`} />
                                    )}
                                    {selectedEvent.type !== 'event' && (resolvedFlightCs || selectedEvent.can_manage_callsigns) && (
                                      <AttendeeCallsignControl
                                        eventType={selectedEvent.type}
                                        sortieId={selectedEvent.id}
                                        attendeeId={att.id}
                                        pilotName={att.callsign}
                                        currentCallsign={resolvedFlightCs}
                                        canManage={Boolean(selectedEvent.can_manage_callsigns)}
                                        isAbsent={isAbsent}
                                        onSaved={(newCs, updatedEvent) =>
                                          handleAttendeeCallsignSaved(
                                            selectedEvent.uid,
                                            selectedEvent.type as 'campaign' | 'training',
                                            att.id,
                                            newCs,
                                            updatedEvent
                                          )
                                        }
                                      />
                                    )}
                                    <span className={`font-display font-semibold ${
                                      isAbsent ? 'line-through text-stone-500' : 'text-stone-100'
                                    }`}>
                                      {att.callsign}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${getRoleBadgeStyle(
                                        att.role
                                      )} ${isAbsent ? 'opacity-60' : ''}`}
                                    >
                                      {att.role_label}
                                    </span>
                                    {att.is_augmentee && <AugmenteeBadge />}
                                    {selectedEvent.check_in_enabled && att.checked_in_at && (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-semibold uppercase">
                                        Checked In ✓
                                      </span>
                                    )}
                                    {(selectedEvent.has_aar || (selectedEvent.type === 'event' && selectedEvent.is_concluded)) && (
                                      att.is_present === false ? (
                                        <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-semibold uppercase">
                                          Not Present
                                        </span>
                                      ) : att.xp_awarded ? (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold font-mono">
                                          +{selectedEvent.xp_reward ?? (selectedEvent.type === 'training' ? 100 : 500)} XP
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold uppercase">
                                          Attended
                                        </span>
                                      )
                                    )}
                                  </div>
                                  <div className="flex items-center gap-3 text-stone-300">
                                    {att.notes && (
                                      <span className="text-xs text-stone-400 italic truncate max-w-xs">
                                        &ldquo;{att.notes}&rdquo;
                                      </span>
                                    )}
                                    {selectedEvent.type !== 'event' && (
                                      <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                                        isAbsent
                                          ? 'bg-stone-900/60 border-stone-800/60 text-stone-500 line-through'
                                          : 'bg-stone-900 border-stone-800 text-amber-300'
                                      }`}>
                                        {att.is_support || ['game_master', 'gm', 'jtac', 'atc', 'gci'].includes((att.role || '').toLowerCase())
                                          ? (att.role_label || 'Support Slot')
                                          : (att.airframe_name || att.airframe_abbreviation || 'TBD')}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )
                    )}

                    {/* OPFOR Roster (if any visible) */}
                    {groupedAttendees.opfor.length > 0 && (
                      <div className="rounded-2xl bg-red-950/20 border border-red-500/30 overflow-hidden">
                        <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/30 flex items-center justify-between text-xs">
                          <span className="font-semibold text-red-300">
                            OPFOR Aggressor Element
                          </span>
                          <span className="tabular-nums text-red-300/80">
                            {selectedEvent.has_aar
                              ? `${groupedAttendees.opfor.filter((a) => a.is_present === true).length} Attended / ${groupedAttendees.opfor.filter((a) => a.is_present === false).length} Absent`
                              : `${groupedAttendees.opfor.length} Pilot${groupedAttendees.opfor.length === 1 ? '' : 's'}`}
                          </span>
                        </div>
                        <div className="divide-y divide-red-500/20">
                          {groupedAttendees.opfor.map((att, idx) => {
                            const resolvedOpforCs =
                              att.flight_callsign ||
                              (att.id
                                ? resolvedAttendeeCallsigns.get(att.id)
                                : undefined);
                            const isAbsent = selectedEvent.has_aar && att.is_present === false;
                            return (
                              <div
                                key={`opfor-${idx}`}
                                className={`px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                                  isAbsent ? 'bg-stone-950/40 opacity-70' : ''
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  {selectedEvent.type !== 'event' && (resolvedOpforCs || selectedEvent.can_manage_callsigns) && (
                                    <AttendeeCallsignControl
                                      eventType={selectedEvent.type}
                                      sortieId={selectedEvent.id}
                                      attendeeId={att.id}
                                      pilotName={att.callsign}
                                      currentCallsign={resolvedOpforCs}
                                      canManage={Boolean(selectedEvent.can_manage_callsigns)}
                                      isOpfor
                                      isAbsent={isAbsent}
                                      onSaved={(newCs, updatedEvent) =>
                                        handleAttendeeCallsignSaved(
                                          selectedEvent.uid,
                                          selectedEvent.type as 'campaign' | 'training',
                                          att.id,
                                          newCs,
                                          updatedEvent
                                        )
                                      }
                                    />
                                  )}
                                  <span className={`font-display font-semibold ${
                                    isAbsent ? 'line-through text-stone-500' : 'text-red-200'
                                  }`}>
                                    {att.callsign}
                                  </span>
                                  {att.is_augmentee && <AugmenteeBadge />}
                                  {selectedEvent.check_in_enabled && att.checked_in_at && (
                                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 text-[10px] font-semibold uppercase">
                                      Checked In ✓
                                    </span>
                                  )}
                                  {selectedEvent.has_aar && (
                                    att.is_present === false ? (
                                      <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-semibold uppercase">
                                        Not Present
                                      </span>
                                    ) : att.xp_awarded ? (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold font-mono">
                                        +{selectedEvent.xp_reward ?? 500} XP
                                      </span>
                                    ) : (
                                      <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold uppercase">
                                        Attended
                                      </span>
                                    )
                                  )}
                                </div>
                                <span className={`px-2 py-0.5 rounded border text-[11px] font-medium ${
                                  isAbsent
                                    ? 'bg-stone-950/60 border-stone-800 text-stone-500 line-through'
                                    : 'bg-stone-950 border-red-500/30 text-red-300'
                                }`}>
                                  {att.airframe_name ||
                                    att.airframe_abbreviation ||
                                    'Classified'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer: External Links */}
            <div className="p-4 sm:px-6 bg-stone-950 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {selectedEvent.discord_event_url && (
                  <button
                    type="button"
                    onClick={() =>
                      selectedEvent.discord_event_url &&
                      openExternalUrl(selectedEvent.discord_event_url)
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <DiscordLogo className="w-4 h-4" />
                    <span>Discord Event</span>
                    <ArrowSquareOut className="w-3.5 h-3.5" />
                  </button>
                )}

                {selectedEvent.discord_thread_url && (
                  <button
                    type="button"
                    onClick={() =>
                      selectedEvent.discord_thread_url &&
                      openExternalUrl(selectedEvent.discord_thread_url)
                    }
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <DiscordLogo className="w-4 h-4" />
                    <span>Briefing Thread</span>
                    <ArrowSquareOut className="w-3.5 h-3.5" />
                  </button>
                )}

                {selectedEvent.aar_discord_url && (
                  <button
                    type="button"
                    onClick={() =>
                      selectedEvent.aar_discord_url &&
                      openExternalUrl(selectedEvent.aar_discord_url)
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <DiscordLogo className="w-4 h-4" />
                    <span>Discord AAR</span>
                    <ArrowSquareOut className="w-3.5 h-3.5" />
                  </button>
                )}

                {selectedEvent.type === 'campaign' && selectedEvent.mission_id && (
                  <button
                    type="button"
                    onClick={() => {
                      const missionId = selectedEvent.mission_id!;
                      const campaignId = selectedEvent.campaign_id ?? null;
                      setSelectedEventUid(null);
                      openCampaignMissionModal(campaignId, missionId);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Target weight="duotone" className="w-4 h-4" />
                    <span>View Mission Briefing &amp; Objectives</span>
                  </button>
                )}

                {selectedEvent.type === 'training' &&
                  (() => {
                    const mapId = selectedEvent.training_map_id ?? selectedEvent.campaign_id;
                    if (!mapId || !trainingMapsList.some((m) => m.id === Number(mapId))) {
                      return null;
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEventUid(null);
                          openTrainingMap(Number(mapId));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <MapTrifold weight="duotone" className="w-4 h-4" />
                        <span>Open Training Map</span>
                      </button>
                    );
                  })()}
              </div>

              <div className="flex items-center gap-2">
                {calendarReturnContext && (
                  <button
                    type="button"
                    onClick={handleStayOnCalendar}
                    className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-stone-100 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Stay on Calendar
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCloseEventModal}
                  className="px-4 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  {calendarReturnContext
                    ? calendarReturnContext.missionId !== null
                      ? 'Return to Mission'
                      : calendarReturnContext.tab === 'campaigns'
                        ? 'Back to Campaigns'
                        : 'Return'
                    : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>,
          document.body
        )}

      {/* RIGHT-CLICK CONTEXT MENU */}
      {contextMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
            className="fixed z-[1500] w-60 rounded-2xl bg-stone-900/95 backdrop-blur-md border border-stone-700/90 shadow-2xl overflow-hidden py-1.5 text-xs"
          >
            {contextMenu.kind === 'day' ? (
              <>
                <div className="px-3 py-1.5 border-b border-stone-800 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                    {contextMenu.dateLabel}
                  </span>
                  <span className="text-[10px] font-mono text-stone-500">
                    {contextMenu.dateKey}
                  </span>
                </div>

                {canCreateCalendarEvent && (
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        const dateKey = contextMenu.dateKey;
                        setContextMenu(null);
                        openCalendarEventWindow({
                          mode: 'create',
                          editingEvent: null,
                          initialDate: dateKey,
                          initialCategory: defaultCreateCategory,
                        });
                      }}
                      className="w-full px-3 py-2 text-left text-stone-100 hover:bg-amber-500/15 hover:text-amber-300 flex items-center gap-2 font-semibold transition-colors cursor-pointer"
                    >
                      <CalendarPlus className="w-4 h-4 text-amber-400" />
                      <span>
                        {isCommunityOnlyEventCreator ? 'New Community Event...' : 'New Event...'}
                      </span>
                    </button>

                    {allowedCalendarCategories.length > 1 && (
                      <>
                        <div className="px-3 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                          Quick Create
                        </div>
                        {(
                          [
                            { cat: 'meeting', label: 'Meeting', dot: 'bg-violet-400' },
                            { cat: 'community', label: 'Community Event', dot: 'bg-teal-400' },
                            { cat: 'administrative', label: 'Administrative', dot: 'bg-slate-400' },
                            { cat: 'briefing', label: 'Briefing', dot: 'bg-indigo-400' },
                          ] as const
                        )
                          .filter((item) => allowedCalendarCategories.includes(item.cat))
                          .map((item) => (
                            <button
                              key={item.cat}
                              type="button"
                              onClick={() => {
                                const dateKey = contextMenu.dateKey;
                                setContextMenu(null);
                                openCalendarEventWindow({
                                  mode: 'create',
                                  editingEvent: null,
                                  initialDate: dateKey,
                                  initialCategory: item.cat,
                                });
                              }}
                              className="w-full px-3 py-1.5 text-left text-stone-300 hover:bg-stone-800 hover:text-stone-100 flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <span className={`w-2 h-2 rounded-full ${item.dot}`} />
                              <span>{item.label}</span>
                            </button>
                          ))}
                      </>
                    )}
                  </div>
                )}

                {canCreateTrainingSortie && (
                  <div className="border-t border-stone-800 pt-1 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        const dateKey = contextMenu.dateKey;
                        setContextMenu(null);
                        openTrainingMissionWindow({
                          mode: 'create',
                          editingSortie: null,
                          initialDate: dateKey,
                        });
                      }}
                      className="w-full px-3 py-2 text-left text-sky-300 hover:bg-sky-500/15 flex items-center gap-2 font-medium transition-colors cursor-pointer"
                    >
                      <GraduationCap className="w-4 h-4 text-sky-400" />
                      <span>Schedule Training Sortie</span>
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="px-3 py-1.5 border-b border-stone-800">
                  <div className="text-[11px] font-semibold text-stone-100 truncate">
                    {contextMenu.event.title}
                  </div>
                  <div className="text-[10px] text-stone-400">
                    {contextMenu.event.type_label} • {formatLocalTime(contextMenu.event.scheduled_at)}
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      const uid = contextMenu.event.uid;
                      setContextMenu(null);
                      setConfirmDeleteEvent(false);
                      setSelectedEventUid(uid);
                    }}
                    className="w-full px-3 py-1.5 text-left text-stone-200 hover:bg-stone-800 flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <Info className="w-4 h-4 text-sky-400" />
                    <span>Inspect / RSVP</span>
                  </button>

                  {contextMenu.event.can_manage_attendance && (
                    <button
                      type="button"
                      onClick={() => {
                        const uid = contextMenu.event.uid;
                        setContextMenu(null);
                        setConfirmDeleteEvent(false);
                        setSelectedEventUid(uid);
                      }}
                      className="w-full px-3 py-1.5 text-left text-stone-200 hover:bg-stone-800 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-emerald-400" />
                      <span>Manage Attendance</span>
                    </button>
                  )}

                  {contextMenu.event.can_edit && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = contextMenu.event;
                        setContextMenu(null);
                        if (target.type === 'training') {
                          openTrainingMissionWindow({ mode: 'edit', editingSortie: target });
                        } else {
                          openCalendarEventWindow({ mode: 'edit', editingEvent: target });
                        }
                      }}
                      className="w-full px-3 py-1.5 text-left text-stone-200 hover:bg-stone-800 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <PencilSimple className="w-4 h-4 text-amber-400" />
                      <span>
                        {contextMenu.event.type === 'training'
                          ? 'Edit Training Mission'
                          : 'Edit Event'}
                      </span>
                    </button>
                  )}

                  {contextMenu.event.can_delete && (
                    <button
                      type="button"
                      onClick={() => {
                        const uid = contextMenu.event.uid;
                        setContextMenu(null);
                        setSelectedEventUid(uid);
                        setConfirmDeleteEvent(true);
                      }}
                      className="w-full px-3 py-1.5 text-left text-red-300 hover:bg-red-500/15 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Trash className="w-4 h-4 text-red-400" />
                      <span>Delete Event</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
