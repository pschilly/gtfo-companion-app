import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowLeft,
  ArrowsClockwise,
  Check,
  CheckCircle,
  CircleNotch,
  Crown,
  FloppyDisk,
  Lock,
  MagnifyingGlass,
  ShieldStar,
  UsersFour,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchLeadershipSquadrons,
  LeadershipManagedSquadron,
  SquadronPositionCode,
  SquadronPositionOption,
  SquadronRosterMember,
  updateLeadershipRosterMember,
} from '../services/squadronManagementService';
import { formatShortDate } from '../utils/formatters';

function getPositionBadgeClass(position: SquadronPositionCode): string {
  switch (position) {
    case 'co':
      return 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300';
    case 'xo':
      return 'bg-sky-500/20 border-sky-500/45 text-sky-300';
    case 'fl':
      return 'bg-amber-500/20 border-amber-500/45 text-amber-300';
    case 'fi':
      return 'bg-rose-500/20 border-rose-500/45 text-rose-300';
    default:
      return 'bg-stone-800 border-stone-700 text-stone-300';
  }
}

function getStatusBadgeClass(color: string): string {
  switch (color) {
    case 'success':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'warning':
      return 'bg-amber-500/15 border-amber-500/35 text-amber-300';
    case 'danger':
      return 'bg-rose-500/15 border-rose-500/35 text-rose-300';
    default:
      return 'bg-stone-800 border-stone-700 text-stone-400';
  }
}

export interface SquadronManagementViewProps {
  initialSquadronId?: number | null;
  onBack: () => void;
  onOpenAdmin?: (squadronId: number) => void;
}

export const SquadronManagementView: React.FC<SquadronManagementViewProps> = ({
  initialSquadronId = null,
  onBack,
  onOpenAdmin,
}) => {
  const {
    settings,
    userSession,
    permissions,
    memberProfile,
    devPermissionOverrides,
    openRosterMember,
    refreshTaskforceData,
    addLog,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [squadrons, setSquadrons] = useState<LeadershipManagedSquadron[]>([]);
  const [positionOptions, setPositionOptions] = useState<SquadronPositionOption[]>([]);
  const [allowedPositions, setAllowedPositions] = useState<SquadronPositionCode[]>([
    'fl',
    'fi',
    'av',
  ]);
  const [authorityInfo, setAuthorityInfo] = useState({
    isSuperAdmin: false,
    isCouncil: false,
    isSquadronLeadership: false,
  });

  const [selectedSquadronId, setSelectedSquadronId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [flightIdDrafts, setFlightIdDrafts] = useState<Record<number, string>>({});
  const [savingMemberIds, setSavingMemberIds] = useState<Record<number, boolean>>({});
  const [savedMemberIds, setSavedMemberIds] = useState<Record<number, boolean>>({});

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchLeadershipSquadrons(baseUrl, userSession?.accessToken);
        const rawList = Array.isArray(res.squadrons) ? res.squadrons : [];

        const effectiveIsSuperAdmin = permissions.is_super_admin;
        const effectiveIsCouncil = permissions.is_council && !effectiveIsSuperAdmin;
        const effectiveIsCoXo =
          !effectiveIsSuperAdmin && !effectiveIsCouncil && permissions.is_squadron_leader;

        let list = rawList;
        if (effectiveIsCoXo) {
          if (import.meta.env.DEV && devPermissionOverrides.enabled) {
            const ownName = (memberProfile.squadronAssignment?.name || '').toLowerCase();
            const ownCode = (memberProfile.squadronAssignment?.code || '').toLowerCase();
            const ownMatched = rawList.filter((sq) => {
              const sName = sq.name.toLowerCase();
              const sAbbr = (sq.abbreviation || '').toLowerCase();
              return (
                (ownName && (sName === ownName || sAbbr === ownName)) ||
                (ownCode && (sName === ownCode || sAbbr === ownCode))
              );
            });
            if (ownMatched.length > 0) {
              list = ownMatched;
            } else if (initialSquadronId !== null) {
              list = rawList.filter((sq) => sq.id === initialSquadronId);
            } else {
              list = [];
            }
          } else {
            const managedIds = permissions.crud.squadrons?.managed_squadron_ids ?? [];
            if (managedIds.length > 0) {
              list = rawList.filter((sq) => managedIds.includes(sq.id));
            }
          }
        }

        setSquadrons(list);
        setPositionOptions(res.position_options || []);

        const usingDevOverride = import.meta.env.DEV && devPermissionOverrides.enabled;
        const resolvedIsSuperAdmin = usingDevOverride
          ? effectiveIsSuperAdmin
          : Boolean(res.permissions?.is_super_admin);
        const resolvedIsCouncil = usingDevOverride
          ? effectiveIsCouncil
          : Boolean(res.permissions?.is_council);
        const resolvedIsLeader = usingDevOverride
          ? effectiveIsCoXo
          : Boolean(res.permissions?.is_squadron_leadership);

        setAllowedPositions(
          resolvedIsSuperAdmin || resolvedIsCouncil ? ['co', 'xo', 'fl', 'fi', 'av'] : ['fl', 'fi', 'av']
        );
        setAuthorityInfo({
          isSuperAdmin: resolvedIsSuperAdmin,
          isCouncil: resolvedIsCouncil,
          isSquadronLeadership: resolvedIsLeader,
        });
        setSelectedSquadronId((prev) => {
          if (initialSquadronId !== null && list.some((s) => s.id === initialSquadronId)) {
            return initialSquadronId;
          }
          if (prev !== null && list.some((s) => s.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load squadron roster management data.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [
      baseUrl,
      userSession?.accessToken,
      permissions.is_super_admin,
      permissions.is_council,
      permissions.is_squadron_leader,
      permissions.crud.squadrons?.managed_squadron_ids,
      devPermissionOverrides.enabled,
      memberProfile.squadronAssignment?.name,
      memberProfile.squadronAssignment?.code,
      initialSquadronId,
    ]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const activeSquadron = useMemo(
    () => squadrons.find((s) => s.id === selectedSquadronId) ?? squadrons[0] ?? null,
    [squadrons, selectedSquadronId]
  );

  useEffect(() => {
    if (!activeSquadron) {
      setFlightIdDrafts({});
      return;
    }
    const drafts: Record<number, string> = {};
    activeSquadron.roster.forEach((m) => {
      drafts[m.id] = m.flight_identifier ?? '';
    });
    setFlightIdDrafts(drafts);
  }, [activeSquadron]);

  const selectablePositionOptions = useMemo(() => {
    const allowedSet = new Set(allowedPositions);
    return positionOptions.filter((opt) => allowedSet.has(opt.value));
  }, [positionOptions, allowedPositions]);

  const filteredRoster = useMemo(() => {
    if (!activeSquadron) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeSquadron.roster.filter((m) => {
      if (statusFilter !== 'all' && m.status.toLowerCase() !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.callsign.toLowerCase().includes(q) ||
        (m.flight_identifier && m.flight_identifier.toLowerCase().includes(q)) ||
        (m.primary_airframe && m.primary_airframe.toLowerCase().includes(q)) ||
        m.position_label.toLowerCase().includes(q)
      );
    });
  }, [activeSquadron, searchQuery, statusFilter]);

  const markMemberSaved = (memberId: number) => {
    setSavedMemberIds((prev) => ({ ...prev, [memberId]: true }));
    window.setTimeout(() => {
      setSavedMemberIds((prev) => {
        const next = { ...prev };
        delete next[memberId];
        return next;
      });
    }, 1800);
  };

  const handlePositionChange = async (
    member: SquadronRosterMember,
    newPosition: SquadronPositionCode
  ) => {
    if (!activeSquadron || newPosition === member.position) return;

    setSavingMemberIds((prev) => ({ ...prev, [member.id]: true }));
    setErrorMsg(null);
    try {
      const res = await updateLeadershipRosterMember(
        baseUrl,
        activeSquadron.id,
        member.id,
        { position: newPosition },
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error('Failed to update flight position.');
      }
      if (Array.isArray(res.roster)) {
        setSquadrons((prev) =>
          prev.map((sq) => (sq.id === activeSquadron.id ? { ...sq, roster: res.roster! } : sq))
        );
      } else {
        await loadData(true);
      }
      markMemberSaved(member.id);
      setStatusBanner(res.message || `Updated ${member.callsign}'s flight position.`);
      addLog('success', 'PORTAL', res.message || `Updated ${member.callsign}'s flight position.`);
      void refreshTaskforceData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update flight position.';
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Squadron position update failed: ${msg}`);
    } finally {
      setSavingMemberIds((prev) => ({ ...prev, [member.id]: false }));
    }
  };

  const handleSaveFlightIdentifier = async (member: SquadronRosterMember) => {
    if (!activeSquadron) return;
    const rawDraft = (flightIdDrafts[member.id] ?? '').trim();
    const current = (member.flight_identifier ?? '').trim();
    if (rawDraft === current) return;

    setSavingMemberIds((prev) => ({ ...prev, [member.id]: true }));
    setErrorMsg(null);
    try {
      const res = await updateLeadershipRosterMember(
        baseUrl,
        activeSquadron.id,
        member.id,
        { flight_identifier: rawDraft !== '' ? rawDraft : null },
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error('Failed to update flight identifier.');
      }
      if (Array.isArray(res.roster)) {
        setSquadrons((prev) =>
          prev.map((sq) => (sq.id === activeSquadron.id ? { ...sq, roster: res.roster! } : sq))
        );
      } else {
        await loadData(true);
      }
      markMemberSaved(member.id);
      setStatusBanner(res.message || `Updated ${member.callsign}'s flight identifier.`);
      addLog(
        'success',
        'PORTAL',
        res.message || `Updated ${member.callsign}'s flight identifier.`
      );
      void refreshTaskforceData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update flight identifier.';
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Flight identifier update failed: ${msg}`);
    } finally {
      setSavingMemberIds((prev) => ({ ...prev, [member.id]: false }));
    }
  };

  const authorityBadgeLabel = authorityInfo.isSuperAdmin
    ? 'Super Admin'
    : authorityInfo.isCouncil
      ? 'Council Member'
      : 'Squadron Leadership';

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Squadron Management breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          { label: 'Squadrons', icon: <AirplaneTilt className="w-3.5 h-3.5" />, onClick: onBack },
          {
            label: 'Manage Roster',
            icon: <ShieldStar className="w-3.5 h-3.5" />,
            badge: squadrons.length || undefined,
          },
        ]}
        badges={
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
            {authorityInfo.isSuperAdmin || authorityInfo.isCouncil ? (
              <Crown className="w-3 h-3 text-amber-400" weight="fill" />
            ) : (
              <ShieldStar className="w-3 h-3 text-amber-400" weight="fill" />
            )}
            <span>{authorityBadgeLabel}</span>
          </span>
        }
        title="Squadron Management"
        subtitle={
          authorityInfo.isSuperAdmin || authorityInfo.isCouncil
            ? 'Assign command billets (CO/XO), flight positions, and flight identifiers across all Task Force squadrons.'
            : 'Assign Flight Instructor, Flight Lead, or Aviator positions and flight identifiers for your squadron roster.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={onBack}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Back to Squadrons</span>
            </button>

            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={isRefreshing || isLoading}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>

            {authorityInfo.isSuperAdmin && onOpenAdmin && activeSquadron && (
              <button
                type="button"
                onClick={() => onOpenAdmin(activeSquadron.id)}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
              >
                <Crown className="w-3.5 h-3.5" weight="fill" />
                <span>Full Squadron Admin</span>
              </button>
            )}
          </>
        }
      />

      {errorMsg && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 px-4 py-3 text-xs text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-300 hover:text-red-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-300 hover:text-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-12 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
          <CircleNotch className="w-5 h-5 animate-spin text-amber-400" />
          <span>Loading squadron rosters...</span>
        </div>
      ) : squadrons.length === 0 ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-12 text-center space-y-2">
          <ShieldStar className="w-10 h-10 text-stone-600 mx-auto" />
          <h3 className="font-display font-bold text-stone-200 text-base">
            No Assigned Squadrons to Manage
          </h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            You do not currently have CO/XO leadership assignment on an active squadron. Contact a
            Council member or Super Admin if this is unexpected.
          </p>
        </div>
      ) : (
        <>
          {/* Squadron Selector Strip (for multi-squadron managers) */}
          {squadrons.length > 1 && (
            <div className="flex flex-wrap gap-2.5">
              {squadrons.map((sq) => {
                const isSelected = activeSquadron?.id === sq.id;
                return (
                  <button
                    key={sq.id}
                    type="button"
                    onClick={() => setSelectedSquadronId(sq.id)}
                    className={`px-3.5 py-2.5 rounded-2xl border flex items-center gap-3 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-200 shadow-lg shadow-amber-950/20'
                        : 'bg-stone-900/90 border-stone-800 hover:border-stone-700 text-stone-300'
                    }`}
                  >
                    {sq.emblem_url ? (
                      <img
                        src={sq.emblem_url}
                        alt={sq.name}
                        className="w-8 h-8 rounded-lg object-contain shrink-0"
                      />
                    ) : (
                      <AirplaneTilt className="w-6 h-6 text-amber-400 shrink-0" />
                    )}
                    <div className="text-left">
                      <div className="text-xs font-display font-bold leading-tight">
                        {sq.abbreviation || sq.name}
                      </div>
                      <div className="text-[11px] text-stone-400">
                        {sq.roster.length} member{sq.roster.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {activeSquadron && (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 shadow-xl overflow-hidden">
              {/* Active Squadron Banner */}
              <div className="p-5 border-b border-stone-800 bg-stone-950/60 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-stone-900 border border-stone-800 p-2 flex items-center justify-center shrink-0">
                    {activeSquadron.emblem_url ? (
                      <img
                        src={activeSquadron.emblem_url}
                        alt={activeSquadron.name}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <AirplaneTilt className="w-7 h-7 text-amber-400" />
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 font-mono text-[11px] font-bold text-amber-300">
                        {activeSquadron.abbreviation}
                      </span>
                      {activeSquadron.is_opfor && (
                        <span className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-bold uppercase">
                          OPFOR
                        </span>
                      )}
                      <h2 className="font-display font-bold text-lg text-stone-100">
                        {activeSquadron.name}
                      </h2>
                    </div>
                    {activeSquadron.nickname && (
                      <p className="text-xs text-amber-400 font-semibold">
                        "{activeSquadron.nickname}"
                      </p>
                    )}
                    {!authorityInfo.isSuperAdmin && !authorityInfo.isCouncil && (
                      <p className="text-[11px] text-stone-400">
                        Leadership permissions: assign{' '}
                        <strong className="text-stone-200">
                          Flight Instructor, Flight Lead, or Aviator
                        </strong>{' '}
                        and update flight identifiers. CO/XO billets are managed by Council Members or Super Admin.
                      </p>
                    )}
                  </div>
                </div>

                {/* Filters */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800 text-[11px] font-semibold">
                    {(['all', 'active', 'reserve', 'inactive'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2.5 py-1 rounded-lg capitalize cursor-pointer transition-colors ${
                          statusFilter === st
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <div className="relative w-full sm:w-64">
                    <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search callsign, flight ID..."
                      className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Roster Table */}
              {filteredRoster.length === 0 ? (
                <div className="p-10 text-center text-xs text-stone-500">
                  No squadron members match the current filter.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-stone-800 bg-stone-950/40 text-[11px] uppercase tracking-wider text-stone-400">
                        <th className="py-3 px-4 font-semibold">Aviator</th>
                        <th className="py-3 px-3 font-semibold">Status</th>
                        <th className="py-3 px-3 font-semibold">Primary Airframe</th>
                        <th className="py-3 px-3 font-semibold">Flight Position</th>
                        <th className="py-3 px-3 font-semibold">Flight Identifier</th>
                        <th className="py-3 px-4 font-semibold text-right">Last DCS Activity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-800/70">
                      {filteredRoster.map((member) => {
                        const isSaving = Boolean(savingMemberIds[member.id]);
                        const isSaved = Boolean(savedMemberIds[member.id]);
                        const draftIdentifier = flightIdDrafts[member.id] ?? '';
                        const identifierDirty =
                          draftIdentifier.trim() !== (member.flight_identifier ?? '').trim();

                        return (
                          <tr
                            key={member.id}
                            className="hover:bg-stone-950/50 transition-colors"
                          >
                            {/* Pilot */}
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-3">
                                <AvatarImage
                                  src={member.avatar}
                                  alt={member.callsign}
                                  className="w-9 h-9 rounded-lg object-cover border border-stone-800 shrink-0"
                                  fallback={
                                    <div className="w-9 h-9 rounded-lg bg-stone-950 border border-stone-800 flex items-center justify-center font-display font-bold text-xs text-amber-400 shrink-0">
                                      {member.callsign.slice(0, 2).toUpperCase()}
                                    </div>
                                  }
                                />
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => openRosterMember(member.id)}
                                    className="font-display font-bold text-sm text-stone-100 hover:text-amber-300 transition-colors text-left cursor-pointer"
                                  >
                                    {member.callsign}
                                  </button>
                                  <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                                    {member.insignia_url && (
                                      <img
                                        src={member.insignia_url}
                                        alt={member.grade_name}
                                        className="w-3.5 h-3.5 object-contain"
                                      />
                                    )}
                                    <span>
                                      {member.grade} • {member.grade_name}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getStatusBadgeClass(
                                  member.status_color
                                )}`}
                              >
                                {member.status_label}
                              </span>
                            </td>

                            {/* Primary Airframe */}
                            <td className="py-3 px-3 text-stone-300">
                              {member.primary_airframe ? (
                                <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] font-medium">
                                  {member.primary_airframe}
                                </span>
                              ) : (
                                <span className="text-stone-600">—</span>
                              )}
                            </td>

                            {/* Flight Position */}
                            <td className="py-3 px-3">
                              {(authorityInfo.isSuperAdmin ||
                                authorityInfo.isCouncil ||
                                (member.can_edit_position &&
                                  member.position !== 'co' &&
                                  member.position !== 'xo')) ? (
                                <select
                                  value={member.position}
                                  disabled={isSaving}
                                  onChange={(e) =>
                                    void handlePositionChange(
                                      member,
                                      e.target.value as SquadronPositionCode
                                    )
                                  }
                                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold bg-stone-950 focus:outline-none focus:border-amber-500/60 cursor-pointer disabled:opacity-50 ${getPositionBadgeClass(
                                    member.position
                                  )}`}
                                >
                                  {selectablePositionOptions.map((opt) => (
                                    <option
                                      key={opt.value}
                                      value={opt.value}
                                      className="bg-stone-950 text-stone-100"
                                    >
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span
                                  title="CO and XO billets can only be modified by Council Members or Super Admin"
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-xs font-semibold ${getPositionBadgeClass(
                                    member.position
                                  )}`}
                                >
                                  <Lock className="w-3 h-3 opacity-80" />
                                  <span>{member.position_label}</span>
                                </span>
                              )}
                            </td>

                            {/* Flight Identifier */}
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-1.5 max-w-[230px]">
                                <input
                                  type="text"
                                  value={draftIdentifier}
                                  disabled={isSaving}
                                  maxLength={64}
                                  placeholder="e.g. Dagger 1-1"
                                  onChange={(e) =>
                                    setFlightIdDrafts((prev) => ({
                                      ...prev,
                                      [member.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleSaveFlightIdentifier(member);
                                    }
                                  }}
                                  className="w-36 px-2.5 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono disabled:opacity-50"
                                />
                                {identifierDirty && (
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => void handleSaveFlightIdentifier(member)}
                                    title="Save flight identifier"
                                    className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer disabled:opacity-50"
                                  >
                                    {isSaving ? (
                                      <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <FloppyDisk className="w-3.5 h-3.5" weight="bold" />
                                    )}
                                  </button>
                                )}
                                {!identifierDirty && isSaving && (
                                  <CircleNotch className="w-3.5 h-3.5 animate-spin text-amber-400" />
                                )}
                                {!identifierDirty && !isSaving && isSaved && (
                                  <Check className="w-4 h-4 text-emerald-400" weight="bold" />
                                )}
                              </div>
                            </td>

                            {/* Last DCS Activity */}
                            <td className="py-3 px-4 text-right text-stone-400 font-mono text-[11px]">
                              {member.dcs_last_seen
                                ? formatShortDate(member.dcs_last_seen)
                                : 'Never Seen'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
