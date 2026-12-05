import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  ArrowsClockwise,
  Briefcase,
  CaretDoubleLeft,
  CaretDoubleRight,
  CaretLeft,
  CaretRight,
  Certificate,
  Crown,
  Funnel,
  Gear,
  MagnifyingGlass,
  Medal,
  ShieldCheck,
  ShieldStar,
  Sparkle,
  Star,
  User,
  UserCheck,
  UsersFour,
  X,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';
import { TaskForceMember, TaskForceRibbon } from '../types';
import { formatShortDate, stripHtml } from '../utils/formatters';

/**
 * Splits ribbons into military-standard rows:
 * - Max 3 ribbons per row.
 * - If total is not a multiple of 3, the TOP row holds the remainder (centered).
 * - Matching the GTFO web portal generator User::renderRibbonRackPng().
 */
function getMilitaryRibbonRows<T>(items: T[], maxColumns = 3): T[][] {
  if (!items || items.length === 0) return [];
  const entryCount = items.length;
  const rowsLayout: number[] = [];

  if (entryCount <= maxColumns) {
    rowsLayout.push(entryCount);
  } else {
    const remainder = entryCount % maxColumns;
    if (remainder > 0) {
      rowsLayout.push(remainder);
    }
    let remaining = entryCount - (remainder > 0 ? remainder : 0);
    while (remaining > 0) {
      rowsLayout.push(maxColumns);
      remaining -= maxColumns;
    }
  }

  const result: T[][] = [];
  let currentIndex = 0;
  for (const count of rowsLayout) {
    result.push(items.slice(currentIndex, currentIndex + count));
    currentIndex += count;
  }
  return result;
}

interface RibbonRackProps {
  ribbons: TaskForceRibbon[];
  rackUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

const RibbonRack: React.FC<RibbonRackProps> = ({ ribbons, rackUrl, size = 'sm' }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const rows = useMemo(() => getMilitaryRibbonRows(ribbons, 3), [ribbons]);

  if (!ribbons || ribbons.length === 0) return null;

  // If a pre-rendered rack PNG from User::renderRibbonRackPng() is available and hasn't errored
  if (rackUrl && !imageFailed) {
    const heightStyle =
      size === 'lg' ? 'h-14 sm:h-16' : size === 'md' ? 'h-10 sm:h-12' : 'h-8 sm:h-9';
    return (
      <div className="flex justify-center items-center py-0.5">
        <img
          src={rackUrl}
          alt="Military Ribbon Rack"
          className={`${heightStyle} max-w-full object-contain filter drop-shadow`}
          onError={() => setImageFailed(true)}
          loading="lazy"
        />
      </div>
    );
  }

  // Fallback: stacked dynamic CSS ribbon tiles matching military order of precedence
  // Aspect ratio is 220:56 (~3.93:1) with seamless 0px gap between tiles
  const tileDims =
    size === 'lg'
      ? 'w-24 h-6 text-xs'
      : size === 'md'
      ? 'w-18 h-4.5 text-[11px] leading-none'
      : 'w-14 h-3.5 text-[10px] leading-none';

  return (
    <div className="flex flex-col items-center justify-center gap-0 py-0.5">
      {rows.map((row, rIdx) => (
        <div key={rIdx} className="flex justify-center items-center gap-0">
          {row.map((ribbon, cIdx) => (
            <div
              key={ribbon.id || `${rIdx}-${cIdx}`}
              title={`${ribbon.name}${ribbon.description ? `: ${stripHtml(ribbon.description)}` : ''}${
                ribbon.issueCount && ribbon.issueCount > 1 ? ` (${ribbon.issueCount}x)` : ''
              }`}
              className={`relative ${tileDims} overflow-hidden border border-stone-800/80 shadow-sm shrink-0 bg-stone-900 group/ribbon cursor-help`}
            >
              <img
                src={ribbon.ribbonUrl}
                alt={ribbon.name}
                className="w-full h-full object-fill"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              {ribbon.issueCount && ribbon.issueCount > 1 && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  {ribbon.numeralUrl ? (
                    <img
                      src={ribbon.numeralUrl}
                      alt={`${ribbon.issueCount}x`}
                      className="h-3 max-w-full object-contain filter drop-shadow"
                    />
                  ) : (
                    <span className="font-mono font-black text-amber-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                      {ribbon.issueCount}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};

interface SquadronLeadershipGroup {
  name: string;
  abbreviation: string | null;
  nickname: string | null;
  emblemUrl: string | null;
  sortOrder: number;
  memberCount: number;
  co: TaskForceMember[];
  xo: TaskForceMember[];
  flightLeaders: TaskForceMember[];
}

const SENIOR_DIRECTOR_SEATS = 4;
const DIRECTOR_SEATS = 3;

interface CouncilLeaderCardProps {
  member: TaskForceMember;
  roleLabel: 'Senior Director' | 'Director';
  tier: 'senior' | 'director';
  onSelect: (member: TaskForceMember) => void;
}

const CouncilLeaderCard: React.FC<CouncilLeaderCardProps> = ({
  member,
  roleLabel,
  tier,
  onSelect,
}) => {
  const isSenior = tier === 'senior';
  return (
    <button
      type="button"
      onClick={() => onSelect(member)}
      className={`text-left w-full p-4 rounded-xl border transition-all cursor-pointer flex flex-col gap-3 group ${
        isSenior
          ? 'bg-gradient-to-br from-amber-950/35 via-stone-950/90 to-stone-950 border-amber-500/40 hover:border-amber-400/70 shadow-lg shadow-amber-950/15'
          : 'bg-gradient-to-br from-sky-950/25 via-stone-950/90 to-stone-950 border-sky-500/30 hover:border-sky-400/60 shadow-md'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {member.insigniaUrl ? (
            <img
              src={member.insigniaUrl}
              alt={member.gradeName}
              className="w-10 h-10 object-contain shrink-0 drop-shadow"
            />
          ) : member.avatar ? (
            <img
              src={member.avatar}
              alt={member.callsign}
              className="w-10 h-10 rounded-xl object-cover border border-stone-700 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-stone-500" />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display font-bold text-base text-stone-100 group-hover:text-amber-200 truncate transition-colors">
                {member.callsign}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-stone-400 min-w-0">
              <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-amber-300 font-mono text-[11px] font-bold shrink-0">
                {member.grade}
              </span>
              <span className="truncate">{member.gradeName}</span>
            </div>
          </div>
        </div>

        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 flex items-center gap-1 ${
            isSenior
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-sky-500/15 border-sky-500/40 text-sky-300'
          }`}
        >
          <Crown className="w-3 h-3" weight="fill" />
          <span>{roleLabel}</span>
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-800/80 text-xs text-stone-400">
        <div className="flex items-center gap-2 min-w-0">
          {member.squadronEmblemUrl && (
            <img
              src={member.squadronEmblemUrl}
              alt={member.squadron || 'Squadron'}
              className="w-4 h-4 object-contain shrink-0"
            />
          )}
          <span className="truncate text-stone-300 font-medium">
            {member.squadronAbbreviation || member.squadron || 'Task Force Staff'}
          </span>
          {member.primaryAirframe && (
            <>
              <span className="text-stone-600">•</span>
              <span className="truncate text-stone-400">
                {member.primaryAirframe}
              </span>
            </>
          )}
        </div>
        <span className="text-[11px] font-mono text-stone-500 shrink-0">
          {member.position}
        </span>
      </div>

      {member.ribbons && member.ribbons.length > 0 && (
        <div className="mt-auto pt-2 border-t border-stone-800/50">
          <RibbonRack ribbons={member.ribbons} rackUrl={member.ribbonRackUrl} size="sm" />
        </div>
      )}
    </button>
  );
};

interface VacantCouncilCardProps {
  roleLabel: 'Senior Director' | 'Director';
  tier: 'senior' | 'director';
}

const VacantCouncilCard: React.FC<VacantCouncilCardProps> = ({ roleLabel, tier }) => {
  const isSenior = tier === 'senior';
  return (
    <div
      className={`text-left w-full p-4 rounded-xl border border-dashed flex flex-col gap-3 select-none ${
        isSenior
          ? 'bg-stone-950/45 border-amber-500/25'
          : 'bg-stone-950/45 border-sky-500/25'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-stone-900/70 border border-dashed border-stone-800 flex items-center justify-center shrink-0">
            <User className="w-5 h-5 text-stone-600" />
          </div>

          <div className="min-w-0">
            <div className="font-display font-semibold text-base text-stone-500 italic truncate">
              Vacant Seat
            </div>
            <div className="text-xs text-stone-600 truncate mt-0.5">
              Unfilled Council Billet
            </div>
          </div>
        </div>

        <span
          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border border-dashed shrink-0 flex items-center gap-1 opacity-75 ${
            isSenior
              ? 'bg-amber-500/5 border-amber-500/30 text-amber-400/75'
              : 'bg-sky-500/5 border-sky-500/30 text-sky-400/75'
          }`}
        >
          {isSenior ? (
            <Crown className="w-3 h-3" />
          ) : (
            <ShieldStar className="w-3 h-3" />
          )}
          <span>{roleLabel}</span>
        </span>
      </div>

      <div className="mt-auto flex items-center justify-between gap-2 pt-2 border-t border-stone-800/60 text-xs text-stone-600">
        <span>Open Seat</span>
        <span className="text-[11px] font-mono">Council</span>
      </div>
    </div>
  );
};

interface SquadronLeaderBranchRowProps {
  badge: 'CO' | 'XO' | 'FL';
  roleTitle: string;
  members: TaskForceMember[];
  accent: 'emerald' | 'sky' | 'amber';
  vacantLabel?: string;
  onSelect: (member: TaskForceMember) => void;
}

const BRANCH_STYLES = {
  emerald: {
    line: 'bg-emerald-500/60',
    badge: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
    cardHover: 'hover:border-emerald-500/45',
  },
  sky: {
    line: 'bg-sky-500/60',
    badge: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
    cardHover: 'hover:border-sky-500/45',
  },
  amber: {
    line: 'bg-amber-500/50',
    badge: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
    cardHover: 'hover:border-amber-500/45',
  },
} as const;

const SquadronLeaderBranchRow: React.FC<SquadronLeaderBranchRowProps> = ({
  badge,
  roleTitle,
  members,
  accent,
  vacantLabel,
  onSelect,
}) => {
  const style = BRANCH_STYLES[accent];

  if (members.length === 0) {
    if (!vacantLabel) return null;
    return (
      <div className="relative flex items-center gap-2.5">
        <span className={`-ml-4 w-3 h-px shrink-0 ${style.line}`} />
        <div className="flex-1 px-3 py-2 rounded-xl bg-stone-950/45 border border-dashed border-stone-800 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-500 font-mono text-[11px] font-bold">
              {badge}
            </span>
            <span className="text-stone-500 italic">{vacantLabel}</span>
          </div>
          <span className="text-[11px] text-stone-600">{roleTitle}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {members.map((member) => (
        <div key={`${badge}-${member.id}`} className="relative flex items-center gap-2.5">
          <span className={`-ml-4 w-3 h-px shrink-0 ${style.line}`} />
          <button
            type="button"
            onClick={() => onSelect(member)}
            className={`flex-1 text-left px-3 py-2 rounded-xl bg-stone-950/80 border border-stone-800/90 ${style.cardHover} transition-all cursor-pointer flex items-center justify-between gap-2.5 group`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`px-1.5 py-0.5 rounded border font-mono text-[11px] font-bold shrink-0 ${style.badge}`}
              >
                {badge}
              </span>
              {member.insigniaUrl ? (
                <img
                  src={member.insigniaUrl}
                  alt={member.gradeName}
                  className="w-7 h-7 object-contain shrink-0"
                />
              ) : (
                <div className="w-7 h-7 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                  <User className="w-3.5 h-3.5 text-stone-500" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-display font-bold text-sm text-stone-100 group-hover:text-amber-200 truncate transition-colors">
                    {member.callsign}
                  </span>
                  <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-800 text-amber-400 font-mono text-[10px] font-bold shrink-0">
                    {member.grade}
                  </span>
                </div>
                <div className="text-[11px] text-stone-400 truncate">
                  {roleTitle}
                  {member.primaryAirframe ? ` • ${member.primaryAirframe}` : ''}
                </div>
              </div>
            </div>
          </button>
        </div>
      ))}
    </div>
  );
};

type RosterCommandTier = 'command' | 'staff' | 'personnel';
type SquadronBilletCode = 'CO' | 'XO' | 'FL' | 'FI' | null;

const COMMAND_TIER_ORDER: Record<RosterCommandTier, number> = {
  command: 0,
  staff: 1,
  personnel: 2,
};

const BILLET_BADGE_STYLES: Record<Exclude<SquadronBilletCode, null>, string> = {
  CO: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
  XO: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
  FL: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  FI: 'bg-orange-500/15 border-orange-500/40 text-orange-300',
};

function parseGradeLevel(grade?: string | null): number {
  const match = /g(\d+)/i.exec(grade || '');
  return match ? Number(match[1]) : -1;
}

function getSquadronBilletCode(position?: string | null): SquadronBilletCode {
  const pos = (position || '').trim().toLowerCase();
  if (!pos) return null;
  if (pos === 'co' || pos === 'commanding officer' || pos.includes('(co)')) {
    return 'CO';
  }
  if (pos === 'xo' || pos === 'executive officer' || pos.includes('(xo)')) {
    return 'XO';
  }
  if (pos === 'fl' || pos === 'flight leader' || pos === 'flight lead' || pos.includes('(fl)')) {
    return 'FL';
  }
  if (pos === 'fi' || pos === 'flight instructor' || pos.includes('instructor')) {
    return 'FI';
  }
  return null;
}

function isSeniorDirectorMember(member: TaskForceMember): boolean {
  return (member.adminPositions || []).some((p) => p.toLowerCase().includes('senior director'));
}

function isDirectorOrCouncilMember(member: TaskForceMember): boolean {
  if (isSeniorDirectorMember(member)) return false;
  return (
    Boolean(member.isCouncil || member.isCouncilMember) ||
    Number(member.id) === 1 ||
    (member.adminPositions || []).some((p) => {
      const lower = p.toLowerCase();
      return lower.includes('director') || lower.includes('council');
    })
  );
}

function hasCustomSquadronStaffPosition(position?: string | null): boolean {
  const pos = (position || '').trim().toLowerCase();
  if (!pos) return false;
  if (['av', 'aviator', 'pilot', 'member'].includes(pos)) return false;
  return getSquadronBilletCode(position) === null;
}

function hasAdminOrSpecialistAppointment(member: TaskForceMember): boolean {
  return (
    (member.adminPositions || []).length > 0 ||
    Boolean(member.isSpecialist || member.isLeadership || member.isSquadronLeader)
  );
}

function classifyMemberCommandStanding(
  member: TaskForceMember,
  isSquadronScoped: boolean
): { tier: RosterCommandTier; priority: number; billet: SquadronBilletCode } {
  const billet = getSquadronBilletCode(member.position);

  if (isSquadronScoped) {
    if (billet === 'CO') return { tier: 'command', priority: 0, billet };
    if (billet === 'XO') return { tier: 'command', priority: 1, billet };
    if (billet === 'FL') return { tier: 'staff', priority: 0, billet };
    if (billet === 'FI') return { tier: 'staff', priority: 1, billet };
    if (hasCustomSquadronStaffPosition(member.position)) {
      return { tier: 'staff', priority: 2, billet };
    }
    if (isSeniorDirectorMember(member)) return { tier: 'staff', priority: 3, billet };
    if (isDirectorOrCouncilMember(member)) return { tier: 'staff', priority: 4, billet };
    if (hasAdminOrSpecialistAppointment(member)) return { tier: 'staff', priority: 5, billet };
    return { tier: 'personnel', priority: 0, billet };
  }

  if (isSeniorDirectorMember(member)) return { tier: 'command', priority: 0, billet };
  if (isDirectorOrCouncilMember(member)) return { tier: 'command', priority: 1, billet };
  if (billet === 'CO') return { tier: 'command', priority: 2, billet };
  if (billet === 'XO') return { tier: 'command', priority: 3, billet };
  if (billet === 'FL') return { tier: 'staff', priority: 0, billet };
  if (billet === 'FI') return { tier: 'staff', priority: 1, billet };
  if (hasCustomSquadronStaffPosition(member.position)) {
    return { tier: 'staff', priority: 2, billet };
  }
  if (hasAdminOrSpecialistAppointment(member)) return { tier: 'staff', priority: 3, billet };
  return { tier: 'personnel', priority: 0, billet };
}

function compareMembersByChainOfCommand(
  a: TaskForceMember,
  b: TaskForceMember,
  isSquadronScoped: boolean
): number {
  const standA = classifyMemberCommandStanding(a, isSquadronScoped);
  const standB = classifyMemberCommandStanding(b, isSquadronScoped);

  const tierDiff = COMMAND_TIER_ORDER[standA.tier] - COMMAND_TIER_ORDER[standB.tier];
  if (tierDiff !== 0) return tierDiff;

  if (standA.priority !== standB.priority) {
    return standA.priority - standB.priority;
  }

  const gradeDiff = parseGradeLevel(b.grade) - parseGradeLevel(a.grade);
  if (gradeDiff !== 0) return gradeDiff;

  const xpDiff = (b.xp || 0) - (a.xp || 0);
  if (xpDiff !== 0) return xpDiff;

  return a.callsign.localeCompare(b.callsign);
}

const ChainConnector: React.FC<{ accent?: 'amber' | 'sky' }> = ({ accent = 'amber' }) => (
  <div className="flex flex-col items-center py-0.5" aria-hidden="true">
    <div
      className={`w-px h-4 bg-gradient-to-b ${
        accent === 'amber' ? 'from-amber-500/45 to-stone-700' : 'from-sky-500/45 to-stone-700'
      }`}
    />
    <div
      className={`w-2 h-2 rotate-45 bg-stone-900 border ${
        accent === 'amber' ? 'border-amber-500/50' : 'border-sky-500/50'
      }`}
    />
    <div className="w-px h-4 bg-gradient-to-b from-stone-700 to-stone-800" />
  </div>
);

interface RosterMemberCardProps {
  member: TaskForceMember;
  onSelect: (member: TaskForceMember) => void;
  onSelectAdminPosition: (pos: string) => void;
}

const RosterMemberCard: React.FC<RosterMemberCardProps> = ({
  member,
  onSelect,
  onSelectAdminPosition,
}) => {
  const isCouncil =
    Boolean(member.isCouncil || member.isCouncilMember) ||
    Number(member.id) === 1 ||
    (Array.isArray(member.adminPositions) &&
      member.adminPositions.some((pos) => {
        const p = pos.toLowerCase();
        return p.includes('director') || p.includes('council');
      }));

  const isLeadership =
    Boolean(member.isLeadership || member.isSquadronLeader) ||
    (member.position &&
      (member.position.toLowerCase().includes('commanding officer') ||
        member.position.toLowerCase().includes('(co)') ||
        member.position.toLowerCase().includes('(xo)') ||
        member.position.toLowerCase().includes('executive officer') ||
        member.position.toLowerCase().includes('flight lead'))) ||
    (Array.isArray(member.adminPositions) &&
      member.adminPositions.some((pos) => {
        const p = pos.toLowerCase();
        return p.includes('leadership') || p.includes('command');
      }));

  const isSpecialist =
    Boolean(member.isSpecialist) ||
    (Array.isArray(member.adminPositions) &&
      member.adminPositions.some((pos) => pos.toLowerCase().includes('specialist')));

  const billetCode = getSquadronBilletCode(member.position);

  let glowStyle = 'border-stone-800 hover:border-stone-700';
  if (isCouncil) {
    glowStyle =
      'border-amber-400/90 shadow-[0_0_18px_rgba(251,191,36,0.35)] ring-1 ring-amber-400/50 hover:shadow-[0_0_26px_rgba(251,191,36,0.55)]';
  } else if (isLeadership) {
    glowStyle =
      'border-emerald-500/90 shadow-[0_0_18px_rgba(16,185,129,0.35)] ring-1 ring-emerald-500/50 hover:shadow-[0_0_26px_rgba(16,185,129,0.55)]';
  } else if (isSpecialist) {
    glowStyle =
      'border-orange-500/90 shadow-[0_0_18px_rgba(249,115,22,0.35)] ring-1 ring-orange-500/50 hover:shadow-[0_0_26px_rgba(249,115,22,0.55)]';
  }

  return (
    <div
      onClick={() => onSelect(member)}
      className={`p-4 rounded-2xl bg-stone-900/90 border transition-all flex flex-col gap-3 cursor-pointer group hover:scale-[1.01] ${glowStyle}`}
    >
      {/* Header: Grade Insignia & Callsign */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-16 h-16 rounded-xl flex items-center justify-center p-1.5 shrink-0 overflow-hidden shadow-inner group-hover:scale-105 transition-transform">
            {member.insigniaUrl ? (
              <img
                src={member.insigniaUrl}
                alt={member.gradeName}
                className="max-h-full max-w-full object-contain filter drop-shadow"
                loading="lazy"
              />
            ) : member.avatar ? (
              <img
                src={member.avatar}
                alt={member.callsign}
                className="w-full h-full object-cover rounded-lg"
                loading="lazy"
              />
            ) : (
              <User className="w-6 h-6 text-stone-500" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-xs font-bold text-amber-300">
                {member.grade}
              </span>
              <h3 className="font-display font-bold text-stone-100 text-base truncate group-hover:text-amber-200 transition-colors">
                {member.callsign}
              </h3>
            </div>
            <p className="text-xs text-stone-400 truncate">
              {member.gradeName}
            </p>
          </div>
        </div>

        {/* Tier Badge */}
        <span
          className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider shrink-0 border flex items-center gap-1 ${
            member.isCore
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-stone-800 border-stone-700 text-stone-300'
          }`}
        >
          {member.isCore && <Star className="w-3 h-3 text-amber-400" weight="fill" />}
          <span>{member.tier}</span>
        </span>
      </div>

      {/* Squadron & Position Details */}
      <div className="pt-2 border-t border-stone-800/80 space-y-2 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 truncate">
            {member.squadronEmblemUrl ? (
              <img
                src={member.squadronEmblemUrl}
                alt={member.squadron || 'Squadron'}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (target.src !== 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png') {
                    target.src = 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';
                  }
                }}
                className="w-5 h-5 object-contain shrink-0"
                loading="lazy"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-stone-500 shrink-0" />
            )}
            <span className="text-stone-300 truncate">
              {member.squadron || '42nd Holding Squadron'}
            </span>
          </div>

          {member.flightIdentifier && (
            <span className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] font-mono text-amber-300 font-bold shrink-0">
              {member.flightIdentifier}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-stone-400">
          <div className="flex items-center gap-1.5 min-w-0">
            {billetCode && (
              <span
                className={`px-1.5 py-0.2 rounded border font-mono text-[10px] font-bold shrink-0 ${BILLET_BADGE_STYLES[billetCode]}`}
              >
                {billetCode}
              </span>
            )}
            <span className="truncate">{member.position || 'Aviator'}</span>
          </div>
        </div>

        {/* Admin & Specialist Appointments */}
        {member.adminPositions && member.adminPositions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-stone-800/60">
            {member.adminPositions.map((pos, pIdx) => {
              const lower = pos.toLowerCase();
              const isDirectorPos = lower.includes('director');
              const isSpecialistPos = lower.includes('specialist');
              const isLeadPos = lower.includes('leadership') || lower.includes('command');

              return (
                <span
                  key={pIdx}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectAdminPosition(pos);
                  }}
                  title={`Filter roster by "${pos}"`}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border flex items-center gap-1 transition-all cursor-pointer hover:brightness-125 ${
                    isDirectorPos
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : isSpecialistPos
                      ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                      : isLeadPos
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-stone-950 border-stone-800 text-stone-300'
                  }`}
                >
                  {isDirectorPos && <Crown className="w-3 h-3 text-amber-400 shrink-0" weight="fill" />}
                  {isSpecialistPos && <Sparkle className="w-3 h-3 text-orange-400 shrink-0" />}
                  {isLeadPos && <ShieldStar className="w-3 h-3 text-emerald-400 shrink-0" />}
                  <span className="truncate">{pos}</span>
                </span>
              );
            })}
          </div>
        )}

        {/* Ribbon Rack (if applicable) */}
        {member.ribbons && member.ribbons.length > 0 && (
          <div className="pt-2 border-t border-stone-800/60 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase text-stone-400 font-semibold tracking-wider flex items-center gap-1">
                <Medal className="w-3.5 h-3.5 text-amber-400" />
                <span>Ribbon Rack</span>
              </span>
              <span className="px-1.5 py-0.2 rounded bg-stone-950 border border-stone-800 text-[11px] tabular-nums text-amber-300 font-semibold">
                {member.ribbons.length} {member.ribbons.length === 1 ? 'Award' : 'Awards'}
              </span>
            </div>
            <div className="p-2 rounded-xl bg-stone-950/90 border border-stone-800/90 shadow-inner flex items-center justify-center overflow-hidden">
              <RibbonRack
                ribbons={member.ribbons}
                rackUrl={member.ribbonRackUrl}
                size="sm"
              />
            </div>
          </div>
        )}
      </div>

      {/* Badges footer */}
      <div className="mt-auto pt-2.5 border-t border-stone-800/60 flex items-center justify-between text-xs tabular-nums text-stone-500">
        <div className="flex items-center gap-3">
          {member.certificatesCount !== undefined && member.certificatesCount > 0 && (
            <span className="flex items-center gap-1 text-stone-400">
              <Certificate className="w-3 h-3 text-amber-400" />
              <span>{member.certificatesCount}</span>
            </span>
          )}
          {member.awardsCount !== undefined && member.awardsCount > 0 && (
            <span className="flex items-center gap-1 text-stone-400">
              <Medal className="w-3 h-3 text-sky-400" />
              <span>{member.awardsCount}</span>
            </span>
          )}
        </div>

        {member.enlistedAt && (
          <span className="text-xs text-stone-500">
            Enlisted {formatShortDate(member.enlistedAt)}
          </span>
        )}
      </div>
    </div>
  );
};

export const TaskForceRosterView: React.FC = () => {
  const {
    taskForceRoster,
    squadronsList,
    rosterCounts,
    isLoadingTaskforce,
    refreshTaskforceData,
    settings,
    setActiveTab,
    rosterSquadronFilter,
    setRosterSquadronFilter,
  } = useApp();

  // Sub-view: Hierarchical Leadership (default) vs Full Roster
  const [activeView, setActiveView] = useState<'roster' | 'leadership'>(() =>
    rosterSquadronFilter ? 'roster' : 'leadership'
  );

  // Local filter initialized from user settings (default false = CORE only)
  const [showAllMembers, setShowAllMembers] = useState<boolean>(
    settings.rosterShowAllMembers ?? false
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSquadron, setSelectedSquadron] = useState<string>('all');
  const [selectedAdminPosition, setSelectedAdminPosition] = useState<string>('all');
  const [selectedMember, setSelectedMember] = useState<TaskForceMember | null>(null);

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(24);

  // Close inspector on Escape key
  React.useEffect(() => {
    if (!selectedMember) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedMember(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedMember]);

  // Derive unique squadrons for filter dropdown
  const availableSquadrons = useMemo(() => {
    const set = new Set<string>();
    taskForceRoster.forEach((m) => {
      if (m.squadron) set.add(m.squadron);
    });
    return Array.from(set).sort();
  }, [taskForceRoster]);

  // Synchronize squadron filter if navigated with a specific squadron selected
  React.useEffect(() => {
    if (rosterSquadronFilter) {
      setActiveView('roster');
      const match = availableSquadrons.find(
        (sq) =>
          sq.toLowerCase() === rosterSquadronFilter.toLowerCase() ||
          sq.toLowerCase().includes(rosterSquadronFilter.toLowerCase()) ||
          rosterSquadronFilter.toLowerCase().includes(sq.toLowerCase())
      );
      if (match) {
        setSelectedSquadron(match);
      } else {
        setSelectedSquadron(rosterSquadronFilter);
      }
      setCurrentPage(1);
    }
  }, [rosterSquadronFilter, availableSquadrons]);

  // Keep local toggle in sync if setting changes externally
  React.useEffect(() => {
    setShowAllMembers(settings.rosterShowAllMembers ?? false);
  }, [settings.rosterShowAllMembers]);

  // Reset page to 1 whenever filters or search change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [showAllMembers, selectedSquadron, selectedAdminPosition, searchQuery]);

  const handleToggleTierFilter = (all: boolean) => {
    setShowAllMembers(all);
  };

  // Derive unique admin & specialist positions for filter dropdown
  const availableAdminPositions = useMemo(() => {
    const set = new Set<string>();
    taskForceRoster.forEach((m) => {
      if (Array.isArray(m.adminPositions)) {
        m.adminPositions.forEach((pos) => {
          if (pos && typeof pos === 'string' && pos.trim()) {
            set.add(pos.trim());
          }
        });
      }
    });
    return Array.from(set).sort();
  }, [taskForceRoster]);

  const isSquadronScoped = selectedSquadron !== 'all';

  // Filtered members list, sorted by Chain of Command -> Grade -> XP -> Callsign
  const filteredMembers = useMemo(() => {
    const filtered = taskForceRoster.filter((m) => {
      // 1. Tier filter: CORE only by default, or all if enabled
      if (!showAllMembers && !m.isCore) {
        return false;
      }
      // 2. Squadron filter
      if (selectedSquadron !== 'all' && m.squadron !== selectedSquadron) {
        return false;
      }
      // 3. Admin position filter
      if (selectedAdminPosition !== 'all') {
        const hasPos =
          Array.isArray(m.adminPositions) &&
          m.adminPositions.some(
            (p) => p.toLowerCase() === selectedAdminPosition.toLowerCase()
          );
        if (!hasPos) return false;
      }
      // 4. Search query
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchesAdmin =
        Array.isArray(m.adminPositions) &&
        m.adminPositions.some((pos) => pos.toLowerCase().includes(q));

      return (
        m.name.toLowerCase().includes(q) ||
        m.callsign.toLowerCase().includes(q) ||
        (m.grade && m.grade.toLowerCase().includes(q)) ||
        (m.gradeName && m.gradeName.toLowerCase().includes(q)) ||
        (m.squadron && m.squadron.toLowerCase().includes(q)) ||
        (m.position && m.position.toLowerCase().includes(q)) ||
        matchesAdmin
      );
    });

    return [...filtered].sort((a, b) =>
      compareMembersByChainOfCommand(a, b, isSquadronScoped)
    );
  }, [
    taskForceRoster,
    showAllMembers,
    selectedSquadron,
    selectedAdminPosition,
    searchQuery,
    isSquadronScoped,
  ]);

  // Partition sorted members into Chain-of-Command tiers
  const commandTierGroups = useMemo(() => {
    const command: TaskForceMember[] = [];
    const staff: TaskForceMember[] = [];
    const personnel: TaskForceMember[] = [];

    filteredMembers.forEach((member) => {
      const { tier } = classifyMemberCommandStanding(member, isSquadronScoped);
      if (tier === 'command') command.push(member);
      else if (tier === 'staff') staff.push(member);
      else personnel.push(member);
    });

    return { command, staff, personnel };
  }, [filteredMembers, isSquadronScoped]);

  const activeSquadronMeta = useMemo(() => {
    if (!isSquadronScoped) return null;
    const sqLower = selectedSquadron.toLowerCase();
    const matched = squadronsList.find(
      (sq) =>
        sq.name.toLowerCase() === sqLower ||
        (sq.abbreviation && sq.abbreviation.toLowerCase() === sqLower) ||
        (sq.code && sq.code.toLowerCase() === sqLower)
    );
    const sampleMember = filteredMembers[0];
    return {
      name: matched?.name || selectedSquadron,
      abbreviation: matched?.abbreviation || sampleMember?.squadronAbbreviation || null,
      nickname: matched?.nickname || null,
      role: matched?.role || null,
      emblemUrl: matched?.emblemUrl || sampleMember?.squadronEmblemUrl || null,
    };
  }, [isSquadronScoped, selectedSquadron, squadronsList, filteredMembers]);

  // Pagination calculations (when squadron-scoped, Command & Staff always stay pinned above paginated Flight Personnel)
  const paginatedTargetCount = isSquadronScoped
    ? commandTierGroups.personnel.length
    : filteredMembers.length;
  const totalPages = Math.max(1, Math.ceil(paginatedTargetCount / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const visibleTierGroups = useMemo(() => {
    if (isSquadronScoped) {
      const startIndex = (safePage - 1) * pageSize;
      return {
        command: commandTierGroups.command,
        staff: commandTierGroups.staff,
        personnel: commandTierGroups.personnel.slice(startIndex, startIndex + pageSize),
      };
    }

    const startIndex = (safePage - 1) * pageSize;
    const pageSlice = filteredMembers.slice(startIndex, startIndex + pageSize);
    const command: TaskForceMember[] = [];
    const staff: TaskForceMember[] = [];
    const personnel: TaskForceMember[] = [];

    pageSlice.forEach((member) => {
      const { tier } = classifyMemberCommandStanding(member, false);
      if (tier === 'command') command.push(member);
      else if (tier === 'staff') staff.push(member);
      else personnel.push(member);
    });

    return { command, staff, personnel };
  }, [isSquadronScoped, commandTierGroups, filteredMembers, safePage, pageSize]);

  const pageNumbers = useMemo(() => {
    const pages: (number | string)[] = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      if (safePage > 3) pages.push('...');
      const start = Math.max(2, safePage - 1);
      const end = Math.min(totalPages - 1, safePage + 1);
      for (let i = start; i <= end; i++) pages.push(i);
      if (safePage < totalPages - 2) pages.push('...');
      pages.push(totalPages);
    }
    return pages;
  }, [totalPages, safePage]);

  const coreCount = rosterCounts.coreCount || taskForceRoster.filter((m) => m.isCore).length;
  const totalCount = rosterCounts.total || taskForceRoster.length;
  const communityCount =
    rosterCounts.communityCount || Math.max(0, totalCount - coreCount);

  // Hierarchical Leadership data: Council (Senior Directors -> Directors) + Squadron Leadership (CO -> XO -> FL)
  const { seniorDirectors, directors, squadronLeadershipGroups, totalUniqueLeaders } = useMemo(() => {
    const hasSeniorDirectorTag = (m: TaskForceMember) =>
      (m.adminPositions || []).some((p) => p.toLowerCase().includes('senior director'));

    const hasDirectorOrCouncil = (m: TaskForceMember) =>
      !hasSeniorDirectorTag(m) &&
      ((m.adminPositions || []).some((p) => p.toLowerCase().includes('director')) ||
        Boolean(m.isCouncil || m.isCouncilMember));

    const seniorList = taskForceRoster.filter(hasSeniorDirectorTag);
    const directorList = taskForceRoster.filter(hasDirectorOrCouncil);

    const squadronCatalogByName = new Map(
      squadronsList.map((sq) => [sq.name.toLowerCase(), sq])
    );
    const squadronCatalogByAbbr = new Map(
      squadronsList
        .filter((sq) => Boolean(sq.abbreviation || sq.code))
        .map((sq) => [(sq.abbreviation || sq.code).toLowerCase(), sq])
    );

    const memberCountBySquadron = new Map<string, number>();
    taskForceRoster.forEach((m) => {
      if (!m.squadron) return;
      const key = m.squadron.toLowerCase();
      memberCountBySquadron.set(key, (memberCountBySquadron.get(key) || 0) + 1);
    });

    const groupsMap = new Map<string, SquadronLeadershipGroup>();

    taskForceRoster.forEach((m) => {
      if (!m.squadron) return;
      const pos = (m.position || '').trim().toLowerCase();
      const isCo = pos === 'co' || pos === 'commanding officer';
      const isXo = pos === 'xo' || pos === 'executive officer';
      const isFl = pos === 'fl' || pos === 'flight leader' || pos === 'flight lead';
      if (!isCo && !isXo && !isFl) return;

      const sqKey = m.squadron.toLowerCase();
      let group = groupsMap.get(sqKey);
      if (!group) {
        const meta =
          squadronCatalogByName.get(sqKey) ||
          (m.squadronAbbreviation
            ? squadronCatalogByAbbr.get(m.squadronAbbreviation.toLowerCase())
            : undefined);
        group = {
          name: meta?.name || m.squadron,
          abbreviation: meta?.abbreviation || m.squadronAbbreviation || null,
          nickname: meta?.nickname || null,
          emblemUrl: meta?.emblemUrl || m.squadronEmblemUrl || null,
          sortOrder: meta?.sortOrder ?? 999,
          memberCount: memberCountBySquadron.get(sqKey) || meta?.pilotsCount || 0,
          co: [],
          xo: [],
          flightLeaders: [],
        };
        groupsMap.set(sqKey, group);
      }

      if (isCo) group.co.push(m);
      else if (isXo) group.xo.push(m);
      else if (isFl) group.flightLeaders.push(m);
    });

    const groups = Array.from(groupsMap.values()).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
    );

    const uniqueIds = new Set<number>();
    seniorList.forEach((m) => uniqueIds.add(m.id));
    directorList.forEach((m) => uniqueIds.add(m.id));
    groups.forEach((g) => {
      g.co.forEach((m) => uniqueIds.add(m.id));
      g.xo.forEach((m) => uniqueIds.add(m.id));
      g.flightLeaders.forEach((m) => uniqueIds.add(m.id));
    });

    return {
      seniorDirectors: seniorList,
      directors: directorList,
      squadronLeadershipGroups: groups,
      totalUniqueLeaders: uniqueIds.size,
    };
  }, [taskForceRoster, squadronsList]);

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      {/* Top Header */}
      <PageHeader
        ariaLabel="Task Force Roster breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          {
            label: 'Taskforce Roster',
            onClick: () => setActiveView('roster'),
          },
          {
            label: activeView === 'leadership' ? 'Leadership' : 'Full Roster',
            icon:
              activeView === 'leadership' ? (
                <Crown className="w-3.5 h-3.5" />
              ) : (
                <UsersFour className="w-3.5 h-3.5" />
              ),
            badge:
              activeView === 'leadership'
                ? totalUniqueLeaders
                : taskForceRoster.length,
          },
        ]}
        title="Task Force Roster"
        subtitle="Official Global Task Force Overlord roster."
        actions={
          <>
            <button
              onClick={() => setActiveTab('settings')}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Configure Roster Defaults in Settings"
            >
              <Gear className="w-3.5 h-3.5 text-stone-400" />
              <span>Roster Settings</span>
            </button>

            <button
              onClick={() => refreshTaskforceData()}
              disabled={isLoadingTaskforce}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-2 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoadingTaskforce ? 'animate-spin' : ''}`} />
              <span>{isLoadingTaskforce ? 'Refreshing...' : 'Refresh Roster'}</span>
            </button>
          </>
        }
      />

      {/* Sub-View Switcher: Leadership Chain of Command vs Full Roster */}
      <div className="inline-flex p-1 rounded-xl bg-stone-950/90 border border-stone-800 shadow-sm">
        <button
          type="button"
          onClick={() => setActiveView('leadership')}
          className={`px-3.5 py-2 rounded-lg text-xs font-display font-semibold transition-all flex items-center gap-2 ${
            activeView === 'leadership'
              ? 'bg-amber-500 text-stone-950 shadow-md font-bold'
              : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          <Crown className="w-4 h-4" weight={activeView === 'leadership' ? 'fill' : 'regular'} />
          <span>Leadership</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono tabular-nums ${
              activeView === 'leadership' ? 'bg-stone-950/20 text-stone-950 font-bold' : 'bg-stone-800 text-stone-400'
            }`}
          >
            {totalUniqueLeaders}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('roster')}
          className={`px-3.5 py-2 rounded-lg text-xs font-display font-semibold transition-all flex items-center gap-2 ${
            activeView === 'roster'
              ? 'bg-amber-500 text-stone-950 shadow-md font-bold'
              : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          <UsersFour className="w-4 h-4" />
          <span>Full Roster</span>
          <span
            className={`px-1.5 py-0.2 rounded-full text-[11px] font-mono tabular-nums ${
              activeView === 'roster' ? 'bg-stone-950/20 text-stone-950 font-bold' : 'bg-stone-800 text-stone-400'
            }`}
          >
            {totalCount}
          </span>
        </button>
      </div>

      {activeView === 'roster' ? (
        <>
          {/* KPI Stats Strip: 3 Cards (CORE, Community, Total) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">CORE Roster</p>
            <p className="text-2xl font-bold font-display tabular-nums text-amber-400 mt-0.5">
              {coreCount}
            </p>
            <p className="text-xs text-stone-500 mt-0.5">
              Primary operational flight personnel
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Star className="w-5 h-5 text-amber-400" weight="fill" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">Community Roster</p>
            <p className="text-2xl font-bold font-display tabular-nums text-sky-400 mt-0.5">
              {communityCount}
            </p>
            <p className="text-xs text-stone-500 mt-0.5">
              Community flight members
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
            <UsersFour className="w-5 h-5 text-sky-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">Total Task Force</p>
            <p className="text-2xl font-bold font-display tabular-nums text-stone-100 mt-0.5">
              {totalCount}
            </p>
            <p className="text-xs text-stone-500 mt-0.5">
              Combined active organization roster
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-stone-300" />
          </div>
        </div>
      </div>

      {/* Control Bar: View Mode Switcher, Squadron Filter, Search */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3 rounded-2xl bg-stone-900/80 border border-stone-800">
        {/* Tier Filter Toggle */}
        <div className="flex items-center gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800 text-xs font-medium self-start lg:self-auto">
          <button
            onClick={() => handleToggleTierFilter(false)}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              !showAllMembers
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Star className="w-3.5 h-3.5" weight={!showAllMembers ? 'fill' : 'regular'} />
            <span>CORE</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[11px] tabular-nums ${
                !showAllMembers ? 'bg-stone-950/20 text-stone-950 font-bold' : 'bg-stone-800 text-stone-400'
              }`}
            >
              {coreCount}
            </span>
          </button>

          <button
            onClick={() => handleToggleTierFilter(true)}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              showAllMembers
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <UsersFour className="w-3.5 h-3.5" />
            <span>All</span>
            <span
              className={`px-1.5 py-0.2 rounded text-[11px] tabular-nums ${
                showAllMembers ? 'bg-stone-950/20 text-stone-950 font-bold' : 'bg-stone-800 text-stone-400'
              }`}
            >
              {totalCount}
            </span>
          </button>
        </div>

        {/* Squadron, Appointment Filter & Search */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 flex-wrap">
          {availableSquadrons.length > 0 && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <Funnel className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <select
                value={selectedSquadron}
                onChange={(e) => {
                  setSelectedSquadron(e.target.value);
                  setRosterSquadronFilter(e.target.value === 'all' ? null : e.target.value);
                  setCurrentPage(1);
                }}
                className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-amber-500/60 w-full sm:w-auto"
              >
                <option value="all">All Squadrons</option>
                {availableSquadrons.map((sq) => (
                  <option key={sq} value={sq}>
                    {sq}
                  </option>
                ))}
              </select>
            </div>
          )}

          {availableAdminPositions.length > 0 && (
            <div className="flex items-center gap-1.5 w-full sm:w-auto">
              <Briefcase className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <select
                value={selectedAdminPosition}
                onChange={(e) => setSelectedAdminPosition(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-amber-500/60 w-full sm:w-auto"
              >
                <option value="all">All Appointments</option>
                {availableAdminPositions.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="relative w-full sm:w-64">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search callsign, squadron, appointment..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Roster Cards Grid */}
      {filteredMembers.length === 0 ? (
        <div className="p-12 rounded-2xl bg-stone-900/60 border border-stone-800 text-center space-y-3">
          <UserCheck className="w-10 h-10 text-stone-600 mx-auto" />
          <h3 className="font-display font-semibold text-stone-300">No Members Match Selected Filter</h3>
          <p className="text-xs text-stone-500">
            {!showAllMembers
              ? 'Try clicking "All Members" above to include community pilots.'
              : 'Try clearing your search query or squadron filter.'}
          </p>
        </div>
      ) : (
        <>
          {/* Active Squadron Chain-of-Command Banner */}
          {isSquadronScoped && activeSquadronMeta && (
            <div className="rounded-2xl bg-gradient-to-r from-emerald-950/35 via-stone-900/90 to-stone-900/90 border border-emerald-500/30 p-4 sm:p-5 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                {activeSquadronMeta.emblemUrl ? (
                  <img
                    src={activeSquadronMeta.emblemUrl}
                    alt={activeSquadronMeta.name}
                    className="w-12 h-12 rounded-xl object-contain bg-stone-950/90 p-1.5 border border-stone-800 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
                    <ShieldStar className="w-6 h-6 text-emerald-400" weight="fill" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display font-bold text-lg text-stone-100 truncate">
                      {activeSquadronMeta.name}
                    </h2>
                    {activeSquadronMeta.abbreviation && (
                      <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-700 text-amber-300 font-mono text-[11px] font-bold shrink-0">
                        {activeSquadronMeta.abbreviation}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-semibold">
                      Chain of Command
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5 truncate">
                    {activeSquadronMeta.nickname ? `"${activeSquadronMeta.nickname}"` : 'Squadron Roster'}
                    {activeSquadronMeta.role ? ` • ${activeSquadronMeta.role}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-lg bg-stone-950/80 border border-emerald-500/30 text-xs text-emerald-300 font-mono tabular-nums">
                  {commandTierGroups.command.length} Command
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-stone-950/80 border border-sky-500/30 text-xs text-sky-300 font-mono tabular-nums">
                  {commandTierGroups.staff.length} Staff
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-stone-950/80 border border-stone-800 text-xs text-stone-300 font-mono tabular-nums">
                  {commandTierGroups.personnel.length} Personnel
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSquadron('all');
                    setRosterSquadronFilter(null);
                    setCurrentPage(1);
                  }}
                  className="px-3 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>All Squadrons</span>
                </button>
              </div>
            </div>
          )}

          {/* Tiered Chain-of-Command Presentation */}
          {(() => {
            const handleFilterByAdmin = (pos: string) => {
              setSelectedAdminPosition(pos);
              setCurrentPage(1);
            };

            const tierConfigs: Array<{
              key: RosterCommandTier;
              members: TaskForceMember[];
              totalInTier: number;
              title: string;
              subtitle: string;
              containerClass: string;
              iconBoxClass: string;
              badgeClass: string;
              icon: React.ReactNode;
              connectorAccent: 'amber' | 'sky';
              useApexGrid: boolean;
            }> = [
              {
                key: 'command',
                members: visibleTierGroups.command,
                totalInTier: commandTierGroups.command.length,
                title: isSquadronScoped ? 'Squadron Command' : 'Command Leadership',
                subtitle: isSquadronScoped
                  ? 'Commanding Officer & Executive Officer'
                  : 'Task Force Council, Commanding Officers & Executive Officers',
                containerClass: isSquadronScoped
                  ? 'rounded-2xl bg-stone-900/75 border border-emerald-500/25 p-4 sm:p-5 shadow-lg space-y-4'
                  : 'rounded-2xl bg-stone-900/75 border border-amber-500/25 p-4 sm:p-5 shadow-lg space-y-4',
                iconBoxClass: isSquadronScoped
                  ? 'w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0'
                  : 'w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0',
                badgeClass: isSquadronScoped
                  ? 'px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-semibold tabular-nums'
                  : 'px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-mono font-semibold tabular-nums',
                icon: isSquadronScoped ? (
                  <ShieldStar className="w-4 h-4 text-emerald-400" weight="fill" />
                ) : (
                  <Crown className="w-4 h-4 text-amber-400" weight="fill" />
                ),
                connectorAccent: 'amber',
                useApexGrid: isSquadronScoped && visibleTierGroups.command.length <= 2,
              },
              {
                key: 'staff',
                members: visibleTierGroups.staff,
                totalInTier: commandTierGroups.staff.length,
                title: isSquadronScoped ? 'Squadron Staff' : 'Staff & Specialists',
                subtitle: 'Flight Leaders, Instructors & Specialist Billets',
                containerClass:
                  'rounded-2xl bg-stone-900/70 border border-sky-500/20 p-4 sm:p-5 shadow-md space-y-4',
                iconBoxClass:
                  'w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center shrink-0',
                badgeClass:
                  'px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[11px] font-mono font-semibold tabular-nums',
                icon: <Briefcase className="w-4 h-4 text-sky-400" weight="fill" />,
                connectorAccent: 'sky',
                useApexGrid: false,
              },
              {
                key: 'personnel',
                members: visibleTierGroups.personnel,
                totalInTier: commandTierGroups.personnel.length,
                title: 'Flight Personnel',
                subtitle: 'Rank & File Aviators — ordered by grade & seniority',
                containerClass:
                  'rounded-2xl bg-stone-900/60 border border-stone-800 p-4 sm:p-5 shadow-md space-y-4',
                iconBoxClass:
                  'w-9 h-9 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center shrink-0',
                badgeClass:
                  'px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-mono font-semibold tabular-nums',
                icon: <UsersFour className="w-4 h-4 text-stone-300" />,
                connectorAccent: 'sky',
                useApexGrid: false,
              },
            ];

            const activeTiers = tierConfigs.filter((t) => t.members.length > 0);

            return (
              <div className="space-y-0">
                {activeTiers.map((tier, idx) => {
                  const gridClass = tier.useApexGrid
                    ? tier.members.length === 1
                      ? 'grid grid-cols-1 gap-4 max-w-xl mx-auto'
                      : 'grid grid-cols-1 md:grid-cols-2 gap-4 max-w-4xl mx-auto'
                    : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 gap-4';

                  const countLabel =
                    tier.members.length === tier.totalInTier
                      ? `${tier.totalInTier}`
                      : `${tier.members.length} of ${tier.totalInTier}`;

                  return (
                    <React.Fragment key={tier.key}>
                      {idx > 0 && <ChainConnector accent={activeTiers[idx - 1].connectorAccent} />}
                      <section className={tier.containerClass}>
                        <div className="flex items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={tier.iconBoxClass}>{tier.icon}</div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h3 className="font-display font-bold text-base text-stone-100 truncate">
                                  {tier.title}
                                </h3>
                                <span className={tier.badgeClass}>{countLabel}</span>
                              </div>
                              <p className="text-xs text-stone-400 truncate">{tier.subtitle}</p>
                            </div>
                          </div>
                        </div>

                        <div className={gridClass}>
                          {tier.members.map((member) => (
                            <RosterMemberCard
                              key={member.id}
                              member={member}
                              onSelect={setSelectedMember}
                              onSelectAdminPosition={handleFilterByAdmin}
                            />
                          ))}
                        </div>
                      </section>
                    </React.Fragment>
                  );
                })}
              </div>
            );
          })()}

          {/* Pagination Controls */}
          {(!isSquadronScoped || commandTierGroups.personnel.length > pageSize) && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-md">
            <div className="text-xs tabular-nums text-stone-400">
              Showing <strong className="text-stone-200">{(safePage - 1) * pageSize + 1}</strong>–
              <strong className="text-stone-200">
                {Math.min(safePage * pageSize, paginatedTargetCount)}
              </strong>{' '}
              of <strong className="text-amber-400">{paginatedTargetCount}</strong>{' '}
              {isSquadronScoped ? 'flight personnel' : 'roster members'}
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-center">
              {/* Page Size Selector */}
              <div className="flex items-center gap-1.5 mr-2 text-xs text-stone-400">
                <span>Per Page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="px-2 py-1 rounded-lg bg-stone-950 border border-stone-800 text-stone-200 text-xs tabular-nums focus:outline-none focus:border-amber-500/60"
                >
                  <option value={12}>12</option>
                  <option value={24}>24</option>
                  <option value={48}>48</option>
                  <option value={96}>96</option>
                </select>
              </div>

              {/* Prev / First Buttons */}
              <button
                onClick={() => setCurrentPage(1)}
                disabled={safePage === 1}
                className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                title="First Page"
              >
                <CaretDoubleLeft className="w-4 h-4" />
              </button>

              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                title="Previous Page"
              >
                <CaretLeft className="w-4 h-4" />
              </button>

              {/* Page Numbers */}
              <div className="flex items-center gap-1">
                {pageNumbers.map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`ellipsis-${idx}`} className="px-1.5 text-stone-600 font-mono text-xs">
                        ...
                      </span>
                    );
                  }
                  const num = p as number;
                  const isActive = num === safePage;
                  return (
                    <button
                      key={num}
                      onClick={() => setCurrentPage(num)}
                      className={`min-w-[32px] h-8 px-2 rounded-lg text-xs font-mono transition-colors ${
                        isActive
                          ? 'bg-amber-500 text-stone-950 font-bold shadow'
                          : 'bg-stone-950 border border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>

              {/* Next / Last Buttons */}
              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                title="Next Page"
              >
                <CaretRight className="w-4 h-4" />
              </button>

              <button
                onClick={() => setCurrentPage(totalPages)}
                disabled={safePage === totalPages}
                className="p-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                title="Last Page"
              >
                <CaretDoubleRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          )}
        </>
      )}
        </>
      ) : (
        /* ============================================================ */
        /* LEADERSHIP HIERARCHY TAB                                     */
        /* ============================================================ */
        <div className="space-y-0">
          {/* Tier 1: Task Force Council */}
          <section className="rounded-2xl bg-stone-900/85 border border-amber-500/25 p-5 sm:p-6 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-stone-800/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                  <Crown className="w-5 h-5 text-amber-400" weight="fill" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-stone-100">
                      Global Task Force Overlord Council
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-mono font-semibold tabular-nums">
                      {seniorDirectors.length + directors.length} Members
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Strategic command, policy, and task force administration
                  </p>
                </div>
              </div>
            </div>

            {/* Sub-tier 1A: Senior Directors */}
            <div className="space-y-3">
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-display font-bold tracking-wider uppercase flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" weight="fill" />
                  <span>
                    Senior Directors ({seniorDirectors.length}/
                    {Math.max(SENIOR_DIRECTOR_SEATS, seniorDirectors.length)})
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {seniorDirectors.map((member) => (
                  <CouncilLeaderCard
                    key={`sd-${member.id}`}
                    member={member}
                    roleLabel="Senior Director"
                    tier="senior"
                    onSelect={setSelectedMember}
                  />
                ))}
                {Array.from({
                  length: Math.max(0, SENIOR_DIRECTOR_SEATS - seniorDirectors.length),
                }).map((_, idx) => (
                  <VacantCouncilCard
                    key={`sd-vacant-${idx}`}
                    roleLabel="Senior Director"
                    tier="senior"
                  />
                ))}
              </div>
            </div>

            {/* Vertical Org-Chart Stem: Senior Directors -> Directors */}
            <div className="flex flex-col items-center py-0.5" aria-hidden="true">
              <div className="w-2 h-2 rounded-full bg-amber-500/60 border border-amber-300/60" />
              <div className="w-px h-6 bg-gradient-to-b from-amber-500/50 to-sky-500/45" />
              <div className="w-2 h-2 rounded-full bg-sky-500/60 border border-sky-300/60" />
            </div>

            {/* Sub-tier 1B: Directors */}
            <div className="space-y-3">
              <div className="flex justify-center">
                <span className="px-3 py-1 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-xs font-display font-bold tracking-wider uppercase flex items-center gap-1.5">
                  <ShieldStar className="w-3.5 h-3.5" weight="fill" />
                  <span>
                    Directors ({directors.length}/{Math.max(DIRECTOR_SEATS, directors.length)})
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 max-w-5xl mx-auto">
                {directors.map((member) => (
                  <CouncilLeaderCard
                    key={`dir-${member.id}`}
                    member={member}
                    roleLabel="Director"
                    tier="director"
                    onSelect={setSelectedMember}
                  />
                ))}
                {Array.from({
                  length: Math.max(0, DIRECTOR_SEATS - directors.length),
                }).map((_, idx) => (
                  <VacantCouncilCard
                    key={`dir-vacant-${idx}`}
                    roleLabel="Director"
                    tier="director"
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Hierarchy Bridge Connector: Council -> Squadron Leadership */}
          <div className="flex flex-col items-center" aria-hidden="true">
            <div className="w-px h-5 bg-gradient-to-b from-amber-500/40 to-stone-700" />
            <div className="w-2.5 h-2.5 rotate-45 bg-stone-900 border border-emerald-500/50" />
            <div className="w-px h-5 bg-gradient-to-b from-stone-700 to-emerald-500/40" />
          </div>

          {/* Tier 2: Squadron Leadership */}
          <section className="rounded-2xl bg-stone-900/85 border border-stone-800 p-5 sm:p-6 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-stone-800/80">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
                  <ShieldStar className="w-5 h-5 text-emerald-400" weight="fill" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-stone-100">
                      Squadron Leadership
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-semibold tabular-nums">
                      {squadronLeadershipGroups.length} Squadrons
                    </span>
                  </div>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Operational squadron command teams including: CO, XO, Flight Leads, and unit level instructors.
                  </p>
                </div>
              </div>
            </div>

            {squadronLeadershipGroups.length === 0 ? (
              <div className="p-8 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-500">
                No squadron leadership billets found in the synced roster.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {squadronLeadershipGroups.map((group) => (
                  <div
                    key={group.name}
                    className="rounded-xl bg-stone-950/65 border border-stone-800/90 p-4 space-y-3.5 flex flex-col"
                  >
                    {/* Squadron Header */}
                    <div className="flex items-start justify-between gap-2.5 pb-3 border-b border-stone-800/80">
                      <div className="flex items-center gap-3 min-w-0">
                        {group.emblemUrl ? (
                          <img
                            src={group.emblemUrl}
                            alt={group.name}
                            className="w-10 h-10 rounded-xl object-contain bg-stone-900 p-1 border border-stone-800 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-xl bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                            <UsersFour className="w-5 h-5 text-stone-500" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h3 className="font-display font-bold text-sm text-stone-100 truncate">
                              {group.name}
                            </h3>
                            {group.abbreviation && (
                              <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-amber-300 font-mono text-[10px] font-bold shrink-0">
                                {group.abbreviation}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-400 truncate mt-0.5">
                            {group.nickname ? `"${group.nickname}"` : 'Operational Squadron'}
                            {group.memberCount > 0 ? ` • ${group.memberCount} Members` : ''}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSquadron(group.name);
                          setRosterSquadronFilter(group.name);
                          setActiveView('roster');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700/80 text-stone-300 hover:text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition-colors shrink-0 cursor-pointer"
                        title={`View ${group.name} in Full Roster`}
                      >
                        <span>Roster</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>

                    {/* Tree Branch: CO -> XO -> Flight Leaders */}
                    <div className="ml-3 pl-4 border-l-2 border-stone-800 space-y-2.5">
                      <SquadronLeaderBranchRow
                        badge="CO"
                        roleTitle="Commanding Officer"
                        members={group.co}
                        accent="emerald"
                        vacantLabel="Vacant"
                        onSelect={setSelectedMember}
                      />
                      <SquadronLeaderBranchRow
                        badge="XO"
                        roleTitle="Executive Officer"
                        members={group.xo}
                        accent="sky"
                        vacantLabel="Vacant"
                        onSelect={setSelectedMember}
                      />
                      <SquadronLeaderBranchRow
                        badge="FL"
                        roleTitle="Flight Leader"
                        members={group.flightLeaders}
                        accent="amber"
                        onSelect={setSelectedMember}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Member Detail Modal */}
      {selectedMember &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setSelectedMember(null)}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1400] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fadeIn cursor-pointer"
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-stone-900 border border-stone-700/80 rounded-2xl max-w-lg w-full overflow-hidden flex flex-col shadow-2xl cursor-default"
          >
            <div className="p-6 pb-4 border-b border-stone-800 flex items-start justify-between gap-4 bg-stone-950/60">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-stone-950 border border-stone-800 flex items-center justify-center p-2 shrink-0">
                  {selectedMember.insigniaUrl ? (
                    <img
                      src={selectedMember.insigniaUrl}
                      alt={selectedMember.gradeName}
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <User className="w-8 h-8 text-stone-500" />
                  )}
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-amber-400 font-mono text-xs font-bold">
                      {selectedMember.grade}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider ${
                        selectedMember.isCore
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-stone-800 text-stone-400'
                      }`}
                    >
                      {selectedMember.tier}
                    </span>
                  </div>
                  <h2 className="font-display font-bold text-xl text-stone-100 mt-1">
                    {selectedMember.callsign}
                  </h2>
                  <p className="text-xs text-stone-400">
                    {selectedMember.gradeName} • {selectedMember.name}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setSelectedMember(null)}
                className="p-1.5 rounded-lg bg-stone-800 text-stone-400 hover:text-stone-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-stone-950 border border-stone-800">
                <div>
                  <span className="text-stone-500 text-[11px] uppercase tracking-wider font-medium">Assigned Squadron</span>
                  <p className="text-stone-200 font-semibold mt-0.5">
                    {selectedMember.squadron || '42nd Holding Squadron'}
                  </p>
                </div>
                <div>
                  <span className="text-stone-500 text-[11px] uppercase tracking-wider font-medium">Operational Position</span>
                  <p className="text-stone-200 font-semibold mt-0.5">
                    {selectedMember.position || 'Aviator'}
                  </p>
                </div>
                <div>
                  <span className="text-stone-500 text-[11px] uppercase tracking-wider font-medium">Total Earned XP</span>
                  <p className="text-amber-400 font-mono font-bold mt-0.5">
                    {selectedMember.xp.toLocaleString()} XP
                  </p>
                </div>
                <div>
                  <span className="text-stone-500 text-[11px] uppercase tracking-wider font-medium">Flight Identifier</span>
                  <p className="text-stone-200 font-mono font-bold mt-0.5">
                    {selectedMember.flightIdentifier || 'None'}
                  </p>
                </div>
              </div>

              {/* Administrative & Specialist Appointments */}
              {selectedMember.adminPositions && selectedMember.adminPositions.length > 0 && (
                <div className="space-y-2 p-3 rounded-xl bg-stone-950 border border-stone-800">
                  <span className="text-stone-400 text-[11px] uppercase font-semibold tracking-wider flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-amber-400" />
                    <span>Administrative &amp; Specialist Appointments</span>
                  </span>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {selectedMember.adminPositions.map((pos, idx) => {
                      const lower = pos.toLowerCase();
                      const isDirector = lower.includes('director');
                      const isSpecialist = lower.includes('specialist');
                      const isLead = lower.includes('leadership') || lower.includes('command');

                      return (
                        <div
                          key={idx}
                          className={`px-3 py-1.5 rounded-lg border flex items-center gap-2 text-xs font-semibold ${
                            isDirector
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              : isSpecialist
                              ? 'bg-orange-500/15 border-orange-500/40 text-orange-300'
                              : isLead
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-stone-900 border-stone-800 text-stone-200'
                          }`}
                        >
                          {isDirector && <Crown className="w-4 h-4 text-amber-400 shrink-0" weight="fill" />}
                          {isSpecialist && <Sparkle className="w-4 h-4 text-orange-400 shrink-0" />}
                          {isLead && <ShieldStar className="w-4 h-4 text-emerald-400 shrink-0" />}
                          <span>{pos}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Official Ribbon Rack & Decorations (if applicable) */}
              {selectedMember.ribbons && selectedMember.ribbons.length > 0 && (
                <div className="space-y-3 p-3.5 rounded-xl bg-stone-950 border border-stone-800">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-400 text-[11px] uppercase font-semibold tracking-wider flex items-center gap-1.5">
                      <Medal className="w-3.5 h-3.5 text-amber-400" />
                      <span>Official Military Ribbon Rack</span>
                    </span>
                    <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] tabular-nums text-amber-300 font-semibold">
                      {selectedMember.ribbons.length} {selectedMember.ribbons.length === 1 ? 'Decoration' : 'Decorations'}
                    </span>
                  </div>

                  {/* Standard Military Ribbon Rack Display (3 per row, top row centered remainder) */}
                  <div className="p-4 rounded-xl bg-stone-900/60 border border-stone-800/80 flex flex-col items-center justify-center shadow-inner">
                    <RibbonRack
                      ribbons={selectedMember.ribbons}
                      rackUrl={selectedMember.ribbonRackUrl}
                      size="lg"
                    />
                  </div>

                  {/* Detailed Citation Breakdown */}
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {selectedMember.ribbons.map((ribbon, rIdx) => (
                      <div
                        key={rIdx}
                        className="p-2 rounded-lg bg-stone-900/40 border border-stone-800/60 flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-3 rounded-[2px] overflow-hidden border border-stone-700/60 shrink-0">
                            <img src={ribbon.ribbonUrl} alt="" className="w-full h-full object-fill" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-stone-200 truncate">{ribbon.name}</p>
                            {ribbon.description && (
                              <p className="text-[11px] text-stone-400 truncate">{stripHtml(ribbon.description)}</p>
                            )}
                          </div>
                        </div>
                        {ribbon.issueCount && ribbon.issueCount > 1 && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] tabular-nums text-amber-300 font-semibold shrink-0">
                            {ribbon.issueCount}x Awarded
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedMember.enlistedAt && (
                <div className="flex items-center justify-between text-stone-400 px-1">
                  <span>Task Force Enlistment:</span>
                  <span className="text-stone-200">{formatShortDate(selectedMember.enlistedAt)}</span>
                </div>
              )}

              <div className="pt-2 border-t border-stone-800 flex items-center justify-between text-stone-400 px-1">
                <span>Earned Certifications:</span>
                <span className="text-amber-300 font-bold">
                  {selectedMember.certificatesCount || 0}
                </span>
              </div>
              <div className="flex items-center justify-between text-stone-400 px-1">
                <span>Decorations &amp; Awards:</span>
                <span className="text-sky-300 font-bold">
                  {selectedMember.awardsCount || 0}
                </span>
              </div>
            </div>

            <div className="p-4 bg-stone-950/80 border-t border-stone-800 flex justify-end">
              <button
                onClick={() => setSelectedMember(null)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs shadow transition-colors"
              >
                Close Dossier
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
