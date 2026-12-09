import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTakeoff,
  AirplaneTilt,
  CalendarBlank,
  CheckCircle,
  CircleNotch,
  Clock,
  Coins,
  DiscordLogo,
  MagnifyingGlass,
  MapTrifold,
  PencilSimple,
  Plus,
  Sword,
  Target,
  Trash,
  Users,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  createCampaignMission,
  deleteCampaignMission,
  fetchCampaignMissionOptions,
  MissionMutationPayload,
  MissionOptionsResponse,
  publishCampaignMissionToDiscord,
  updateCampaignMission,
} from '../../services/campaignCrudService';
import { CampaignItem, CampaignMissionItem } from '../../types';
import { CampaignMissionCrudModal } from './CampaignMissionCrudModal';
import { MissionModalSection } from './CampaignMissionModal';
import {
  formatDateTimeShort,
  formatLocalDateTimeCompact,
  getMissionStatusBadgeClasses,
  renderResourceIcon,
} from './utils';

interface CampaignMissionsTabProps {
  campaign: CampaignItem;
  onInspectMission: (mission: CampaignMissionItem, section?: MissionModalSection) => void;
  onOpenOnMap: (missionId: number) => void;
}

type MissionStatusFilter = 'all' | 'active_open' | 'completed' | 'has_aar';

export const CampaignMissionsTab: React.FC<CampaignMissionsTabProps> = ({
  campaign,
  onInspectMission,
  onOpenOnMap,
}) => {
  const {
    userSession,
    settings,
    permissions,
    devPermissionOverrides,
    upcomingCalendarEvents,
    openSortieInCalendar,
    refreshCampaigns,
    addLog,
    addNotification,
  } = useApp();
  const [statusFilter, setStatusFilter] = useState<MissionStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Council / Super Admin Mission CRUD state
  const [missionOptions, setMissionOptions] = useState<MissionOptionsResponse | null>(null);
  const [isMissionModalOpen, setIsMissionModalOpen] = useState(false);
  const [editingMission, setEditingMission] = useState<CampaignMissionItem | null>(null);
  const [isSavingMission, setIsSavingMission] = useState(false);
  const [missionFormError, setMissionFormError] = useState<string | null>(null);
  const [deletingMissionId, setDeletingMissionId] = useState<number | null>(null);
  const [publishingDiscordMissionId, setPublishingDiscordMissionId] = useState<number | null>(null);
  const [missionPendingDelete, setMissionPendingDelete] = useState<CampaignMissionItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Floating toast feedback for mission CRUD actions
  const [toast, setToast] = useState<{
    level: 'success' | 'error';
    title: string;
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((level: 'success' | 'error', title: string, message: string) => {
    setToast({ level, title, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!missionPendingDelete) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && deletingMissionId === null) {
        setMissionPendingDelete(null);
        setDeleteError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [missionPendingDelete, deletingMissionId]);

  const effectiveMissionPerms =
    import.meta.env.DEV && devPermissionOverrides.enabled
      ? permissions.crud.missions
      : missionOptions?.permissions || permissions.crud.missions;
  const canManageMissions = Boolean(
    effectiveMissionPerms
      ? effectiveMissionPerms.can_manage
      : permissions.is_super_admin || permissions.is_council
  );

  useEffect(() => {
    if (!canManageMissions) return;
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    fetchCampaignMissionOptions(baseUrl, campaign.id, userSession?.accessToken)
      .then((res) => setMissionOptions(res))
      .catch(() => {});
  }, [campaign.id, canManageMissions, settings.memberPortalApiUrl, userSession?.accessToken]);

  const handleSaveMission = async (payload: MissionMutationPayload) => {
    setIsSavingMission(true);
    setMissionFormError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const isEditing = Boolean(editingMission);
    const missionName = payload.name || editingMission?.name || 'Mission';
    try {
      if (editingMission) {
        await updateCampaignMission(baseUrl, campaign.id, editingMission.id, payload, userSession?.accessToken);
      } else {
        await createCampaignMission(baseUrl, campaign.id, payload, userSession?.accessToken);
      }
      setIsMissionModalOpen(false);
      setEditingMission(null);
      await refreshCampaigns();
      const title = isEditing ? 'Mission Updated' : 'Mission Created';
      const msg = isEditing
        ? `Saved changes to "${missionName}".`
        : `"${missionName}" has been added to ${campaign.name}.`;
      addLog('success', 'PORTAL', `${title}: ${missionName}`);
      addNotification({
        title,
        message: msg,
        category: 'flight_plan',
        fingerprint: `mission:${isEditing ? 'updated' : 'created'}:${campaign.id}:${missionName}:${Date.now()}`,
      });
      showToast('success', title, msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err
            : 'Unable to save mission.';
      addLog('error', 'PORTAL', `Failed to save mission "${missionName}": ${msg}`);
      setMissionFormError(msg);
    } finally {
      setIsSavingMission(false);
    }
  };

  const handlePublishMissionDiscord = async (mission: CampaignMissionItem) => {
    setPublishingDiscordMissionId(mission.id);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const res = await publishCampaignMissionToDiscord(
        baseUrl,
        campaign.id,
        mission.id,
        userSession?.accessToken
      );
      await refreshCampaigns();
      const title = res.action === 'synced' ? 'Discord Thread Synced' : 'Published to Discord';
      const msg = res.message || `"${mission.name}" has been synced to Discord.`;
      addLog('success', 'PORTAL', `${title}: ${mission.name}`);
      addNotification({
        title,
        message: msg,
        category: 'flight_plan',
        fingerprint: `mission:discord:${mission.id}:${Date.now()}`,
      });
      showToast('success', title, msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish mission to Discord.';
      addLog('error', 'PORTAL', `Discord publish failed for "${mission.name}": ${msg}`);
      showToast('error', 'Discord Publish Failed', msg);
    } finally {
      setPublishingDiscordMissionId(null);
    }
  };

  const handleConfirmDeleteMission = async () => {
    if (!missionPendingDelete) return;
    const mission = missionPendingDelete;
    setDeletingMissionId(mission.id);
    setDeleteError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await deleteCampaignMission(baseUrl, campaign.id, mission.id, userSession?.accessToken);
      setMissionPendingDelete(null);
      await refreshCampaigns();
      const msg = `"${mission.name}" has been removed from ${campaign.name}.`;
      addLog('info', 'PORTAL', `Mission deleted: ${mission.name}`);
      addNotification({
        title: 'Mission Deleted',
        message: msg,
        category: 'flight_plan',
        fingerprint: `mission:deleted:${campaign.id}:${mission.id}:${Date.now()}`,
      });
      showToast('success', 'Mission Deleted', msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err
            : 'Unable to delete mission.';
      addLog('error', 'PORTAL', `Failed to delete mission "${mission.name}": ${msg}`);
      setDeleteError(msg);
    } finally {
      setDeletingMissionId(null);
    }
  };

  const allMissions = useMemo(() => campaign.missions || [], [campaign.missions]);

  const activeOpenCount = useMemo(
    () => allMissions.filter((m) => ['open', 'active'].includes(m.status.toLowerCase())).length,
    [allMissions]
  );

  const completedCount = useMemo(
    () => allMissions.filter((m) => m.status.toLowerCase() === 'completed').length,
    [allMissions]
  );

  const aarCount = useMemo(
    () => allMissions.filter((m) => (m.sorties || []).some((s) => s.hasAar)).length,
    [allMissions]
  );

  const calendarAttendeeByUid = useMemo(() => {
    const map = new Map<string, boolean>();
    upcomingCalendarEvents.forEach((ev) => {
      if (ev.is_attending) {
        map.set(ev.uid, true);
      }
    });
    return map;
  }, [upcomingCalendarEvents]);

  const filteredMissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMissions.filter((m) => {
      const st = m.status.toLowerCase();
      const hasAar = (m.sorties || []).some((s) => s.hasAar);

      if (statusFilter === 'active_open' && st !== 'open' && st !== 'active') {
        return false;
      }
      if (statusFilter === 'completed' && st !== 'completed') {
        return false;
      }
      if (statusFilter === 'has_aar' && !hasAar) {
        return false;
      }

      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.taskingName.toLowerCase().includes(q) ||
        (m.squadronName && m.squadronName.toLowerCase().includes(q)) ||
        (m.weather && m.weather.toLowerCase().includes(q)) ||
        m.objectives.some((o) => (o.objective || o.name).toLowerCase().includes(q)) ||
        m.sorties.some(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.aarNotes && s.aarNotes.toLowerCase().includes(q))
        )
      );
    });
  }, [allMissions, searchQuery, statusFilter]);

  const activeList = useMemo(
    () => filteredMissions.filter((m) => ['open', 'active'].includes(m.status.toLowerCase())),
    [filteredMissions]
  );

  const completedList = useMemo(
    () => filteredMissions.filter((m) => m.status.toLowerCase() === 'completed'),
    [filteredMissions]
  );

  const shouldShowGrouped =
    statusFilter === 'all' && activeList.length > 0 && completedList.length > 0;

  const renderMissionCard = (mission: CampaignMissionItem) => {
    const missionSorties = mission.sorties || [];
    const missionHasAar = missionSorties.some((s) => s.hasAar);
    const totalRosterCount = missionSorties.reduce((acc, s) => acc + (s.attendeesCount || 0), 0);

    return (
      <div
        key={mission.id}
        className="rounded-3xl border border-stone-800 bg-stone-900/90 hover:border-stone-700 p-5 shadow-xl space-y-4 transition-colors"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider border ${getMissionStatusBadgeClasses(
                  mission.status
                )}`}
              >
                {mission.statusLabel}
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/25">
                {mission.taskingName}
              </span>
              {missionHasAar && (
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  AAR Filed
                </span>
              )}
              {mission.squadronName && (
                <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-stone-950 text-stone-300 border border-stone-800">
                  {mission.squadronName}
                </span>
              )}
              {mission.planningUserName && (
                <span className="text-xs text-stone-400">
                  Planner: <strong className="text-stone-200">{mission.planningUserName}</strong>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => onInspectMission(mission, 'overview')}
              className="text-left group block"
            >
              <h3 className="font-display text-lg font-bold text-stone-100 group-hover:text-amber-300 transition-colors">
                {mission.name}
              </h3>
            </button>

            {mission.weather && (
              <p className="text-xs font-mono text-stone-400">WX: {mission.weather}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canManageMissions && (
              <>
                <button
                  type="button"
                  disabled={publishingDiscordMissionId === mission.id}
                  onClick={() => void handlePublishMissionDiscord(mission)}
                  className="p-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer disabled:opacity-50"
                  title={
                    mission.discordThreadUrl
                      ? 'Sync Discord Thread'
                      : 'Publish Mission to Discord'
                  }
                >
                  {publishingDiscordMissionId === mission.id ? (
                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <DiscordLogo className="w-3.5 h-3.5" weight="fill" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingMission(mission);
                    setMissionFormError(null);
                    setIsMissionModalOpen(true);
                  }}
                  className="p-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                  title="Edit Mission"
                >
                  <PencilSimple className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={deletingMissionId === mission.id}
                  onClick={() => {
                    setDeleteError(null);
                    setMissionPendingDelete(mission);
                  }}
                  className="p-2 rounded-xl bg-stone-950 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 transition-colors cursor-pointer disabled:opacity-50"
                  title="Delete Mission"
                >
                  <Trash className="w-3.5 h-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onInspectMission(mission, 'overview')}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold flex items-center gap-1.5 shadow-md shadow-amber-500/15 transition-colors"
            >
              <Target weight="bold" className="w-3.5 h-3.5" />
              <span>Mission Briefing</span>
            </button>

            {missionHasAar && (
              <button
                type="button"
                onClick={() => onInspectMission(mission, 'aar')}
                className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-300 flex items-center gap-1.5 transition-colors"
              >
                <Sword className="w-3.5 h-3.5" />
                <span>View AAR</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenOnMap(mission.id)}
              className="px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-xs font-semibold text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <MapTrifold weight="duotone" className="w-4 h-4" />
              <span>Map</span>
            </button>
          </div>
        </div>

        {/* Sorties & Calendar Links Strip */}
        {missionSorties.length > 0 ? (
          <div className="space-y-2 pt-2 border-t border-stone-800/70">
            <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-400 flex items-center justify-between">
              <span>Sorties &amp; Execution Schedule ({missionSorties.length})</span>
              <button
                type="button"
                onClick={() => onInspectMission(mission, 'sorties')}
                className="text-amber-400 hover:text-amber-300 normal-case font-medium hover:underline"
              >
                inspect full roster &rarr;
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-2">
              {missionSorties.map((sortie) => {
                const isAttending = Boolean(
                  calendarAttendeeByUid.get(sortie.calendarEventUid) ||
                    (userSession?.id &&
                      sortie.attendees.some(
                        (a) => a.discordId && String(a.discordId) === String(userSession.id)
                      ))
                );

                return (
                  <div
                    key={sortie.id}
                    className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                      isAttending
                        ? 'bg-emerald-950/20 border-emerald-500/35'
                        : 'bg-stone-950/70 border-stone-800/90'
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-stone-100">{sortie.name}</span>
                        {sortie.hasAar ? (
                          <span className="px-1.5 py-0.2 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-semibold uppercase">
                            AAR
                          </span>
                        ) : sortie.isSignupOpen ? (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold uppercase">
                            RSVP Open
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.2 rounded bg-stone-800 text-stone-400 border border-stone-700 text-[11px] font-semibold uppercase">
                            Closed
                          </span>
                        )}
                        {isAttending && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-stone-950 text-[11px] font-bold uppercase">
                            ✓ Attending
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-stone-400 flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-1 font-mono text-stone-300">
                          <Clock className="w-3 h-3 text-amber-400" />
                          {sortie.scheduledAt ? formatLocalDateTimeCompact(sortie.scheduledAt) : 'TBD'}
                        </span>
                        <span>&bull;</span>
                        <span className="tabular-nums">
                          {sortie.hasAar
                            ? `${sortie.attendedCount} flew`
                            : `${sortie.attendeesCount} pilot${
                                sortie.attendeesCount === 1 ? '' : 's'
                              }`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          openSortieInCalendar(sortie.id, {
                            missionId: null,
                            missionSection: 'overview',
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-amber-300 text-xs font-medium flex items-center gap-1 transition-colors"
                        title="Open this sortie in Event Calendar to inspect or RSVP"
                      >
                        <CalendarBlank className="w-3 h-3" />
                        <span>{sortie.isSignupOpen ? 'Calendar / RSVP' : 'Calendar'}</span>
                      </button>

                      {sortie.hasAar && (
                        <button
                          type="button"
                          onClick={() => onInspectMission(mission, 'aar')}
                          className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-semibold"
                        >
                          AAR
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : mission.startTime ? (
          <div className="flex items-center gap-2 text-xs text-stone-400 pt-1">
            <Clock className="w-3.5 h-3.5 text-stone-500" />
            <span>
              Scheduled: <span className="font-mono">{formatDateTimeShort(mission.startTime)}</span>
            </span>
          </div>
        ) : null}

        {/* Actual Objectives Names Preview */}
        {mission.objectives.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-stone-800/70">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-stone-400 font-semibold">
              <span>
                Tactical Objectives ({mission.completedObjectivesCount}/{mission.objectivesCount}{' '}
                Complete)
              </span>
              <button
                type="button"
                onClick={() => onInspectMission(mission, 'objectives')}
                className="text-amber-400 hover:text-amber-300 normal-case font-medium hover:underline"
              >
                full breakdown &rarr;
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-2">
              {mission.objectives.slice(0, 6).map((obj, idx) => (
                <div
                  key={`${mission.id}-card-obj-${idx}`}
                  className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    obj.isCompleted
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-100'
                      : 'bg-stone-950/70 border-stone-800 text-stone-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {obj.isCompleted ? (
                      <CheckCircle weight="fill" className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          obj.priority === 'high'
                            ? 'bg-rose-400'
                            : obj.priority === 'medium'
                            ? 'bg-amber-400'
                            : 'bg-stone-500'
                        }`}
                      />
                    )}
                    <span className="font-medium truncate">{obj.objective || obj.name}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px]">
                    {obj.points !== undefined && obj.points > 0 && (
                      <span className="px-1.5 py-0.2 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold">
                        +{obj.points} {obj.resourceShortLabel || 'CR'}
                      </span>
                    )}
                    <span className="px-1.5 py-0.2 rounded font-sans bg-stone-900 border border-stone-800 uppercase text-stone-400">
                      {obj.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {mission.objectives.length > 6 && (
              <button
                type="button"
                onClick={() => onInspectMission(mission, 'objectives')}
                className="text-xs font-medium text-amber-400 hover:underline"
              >
                + {mission.objectives.length - 6} more objective(s) — view all
              </button>
            )}
          </div>
        )}

        {/* Stats Footer */}
        <div className="pt-3 border-t border-stone-800/80 flex items-center justify-between gap-3 flex-wrap text-xs text-stone-400">
          <div className="flex items-center gap-4 flex-wrap tabular-nums">
            <span className="flex items-center gap-1 text-stone-300">
              <AirplaneTilt weight="duotone" className="w-3.5 h-3.5 text-sky-400" />
              <strong>{mission.flightsCount}</strong> Flight(s)
            </span>
            {totalRosterCount > 0 && (
              <span className="flex items-center gap-1 text-stone-300">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <strong>{totalRosterCount}</strong> Rostered
              </span>
            )}
            {mission.rewardBadges.length > 0 && (
              <span className="flex items-center gap-1.5 font-mono text-amber-300 text-xs">
                <Coins weight="duotone" className="w-3.5 h-3.5 text-amber-400" />
                <span>
                  {mission.rewardBadges
                    .map((b) => `${b.amount.toLocaleString()} ${b.shortLabel}`)
                    .join(' • ')}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            {mission.lat !== null &&
              mission.lat !== undefined &&
              mission.lng !== null &&
              mission.lng !== undefined && (
                <span className="font-mono text-stone-500">
                  {mission.lat.toFixed(3)}°, {mission.lng.toFixed(3)}°
                </span>
              )}
            <button
              type="button"
              onClick={() => onInspectMission(mission, 'comms_packages')}
              className="text-stone-400 hover:text-amber-300 font-medium transition-colors"
            >
              Comms &amp; Plans &rarr;
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Filters */}
      <div className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <AirplaneTakeoff weight="duotone" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-stone-100">
                Campaign Missions Directory
              </h2>
              <p className="text-xs text-stone-400">
                Active &amp; completed missions, tactical objectives, sorties, AAR debriefs &amp; calendar links for {campaign.name}
              </p>
            </div>
          </div>

          {canManageMissions && (
            <button
              type="button"
              onClick={() => {
                setEditingMission(null);
                setMissionFormError(null);
                setIsMissionModalOpen(true);
              }}
              className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer self-start md:self-auto"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>New Mission</span>
            </button>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-stone-800/80">
          <div className="flex items-center bg-stone-950 rounded-xl border border-stone-800 p-1 text-xs font-medium flex-wrap gap-1 tabular-nums">
            {(
              [
                { id: 'all', label: `All (${allMissions.length})` },
                { id: 'active_open', label: `Active & Open (${activeOpenCount})` },
                { id: 'completed', label: `Completed (${completedCount})` },
                { id: 'has_aar', label: `With AAR (${aarCount})` },
              ] as { id: MissionStatusFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 max-w-sm">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search missions, objectives, sorties, AAR..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/50"
            />
          </div>
        </div>
      </div>

      {/* Missions List (Grouped when viewing All with both Active & Completed) */}
      {filteredMissions.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 p-12 text-center space-y-2">
          <AirplaneTakeoff className="w-10 h-10 text-stone-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-300">No Matching Missions</p>
          <p className="text-xs text-stone-500">
            {allMissions.length === 0
              ? 'No missions have been published for this campaign yet.'
              : 'Try adjusting your status filter or search query.'}
          </p>
        </div>
      ) : shouldShowGrouped ? (
        <div className="space-y-6">
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Current Active &amp; Open Operations ({activeList.length})
              </h3>
            </div>
            <div className="space-y-4">{activeList.map(renderMissionCard)}</div>
          </section>

          <section className="space-y-3 pt-2">
            <div className="flex items-center gap-2 px-1">
              <span className="w-2 h-2 rounded-full bg-blue-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-blue-300">
                Completed Operations &amp; Archives ({completedList.length})
              </h3>
            </div>
            <div className="space-y-4">{completedList.map(renderMissionCard)}</div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">{filteredMissions.map(renderMissionCard)}</div>
      )}
      <CampaignMissionCrudModal
        isOpen={isMissionModalOpen}
        campaignId={campaign.id}
        theatreName={campaign.theatre}
        editingMission={editingMission}
        options={missionOptions}
        isSaving={isSavingMission}
        errorMsg={missionFormError}
        onClose={() => {
          setIsMissionModalOpen(false);
          setEditingMission(null);
        }}
        onSubmit={handleSaveMission}
      />

      {/* Styled Delete Mission Confirmation Modal */}
      {missionPendingDelete &&
        createPortal(
          <div
            onClick={() => {
              if (deletingMissionId === null) {
                setMissionPendingDelete(null);
                setDeleteError(null);
              }
            }}
            className="fixed inset-0 z-[110] bg-stone-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150"
            >
              {/* Header */}
              <div className="px-5 py-4 bg-stone-950/90 border-b border-stone-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                    <Trash className="w-4 h-4" weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base font-bold text-stone-100">
                      Delete Campaign Mission
                    </h3>
                    <p className="text-xs text-stone-400 truncate">
                      {campaign.name}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={deletingMissionId !== null}
                  onClick={() => {
                    setMissionPendingDelete(null);
                    setDeleteError(null);
                  }}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 border border-stone-800 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4">
                <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800/90 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${getMissionStatusBadgeClasses(
                        missionPendingDelete.status
                      )}`}
                    >
                      {missionPendingDelete.statusLabel}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/25">
                      {missionPendingDelete.taskingName}
                    </span>
                  </div>
                  <div className="font-display font-bold text-sm text-stone-100 break-words">
                    {missionPendingDelete.name}
                  </div>
                  {missionPendingDelete.objectivesCount > 0 && (
                    <div className="text-[11px] text-stone-400">
                      {missionPendingDelete.objectivesCount} objective
                      {missionPendingDelete.objectivesCount === 1 ? '' : 's'}
                      {missionPendingDelete.sorties.length > 0
                        ? ` • ${missionPendingDelete.sorties.length} sortie${
                            missionPendingDelete.sorties.length === 1 ? '' : 's'
                          }`
                        : ''}
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2.5 text-xs text-stone-300 leading-relaxed bg-red-500/10 border border-red-500/25 p-3 rounded-xl">
                  <Warning className="w-4 h-4 text-red-400 shrink-0 mt-0.5" weight="fill" />
                  <p>
                    Are you sure you want to delete this mission? It will be removed from the
                    campaign directory and tactical map.
                  </p>
                </div>

                {deleteError && (
                  <div className="flex items-start gap-2 text-xs text-red-200 bg-red-950/70 border border-red-500/35 p-3 rounded-xl">
                    <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" weight="fill" />
                    <span>{deleteError}</span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 bg-stone-950/90 border-t border-stone-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={deletingMissionId !== null}
                  onClick={() => {
                    setMissionPendingDelete(null);
                    setDeleteError(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingMissionId !== null}
                  onClick={() => void handleConfirmDeleteMission()}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-red-950/60 transition-all cursor-pointer disabled:opacity-50"
                >
                  {deletingMissionId !== null ? (
                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash className="w-3.5 h-3.5" weight="bold" />
                  )}
                  <span>{deletingMissionId !== null ? 'Deleting...' : 'Delete Mission'}</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Floating Toast Notification */}
      {toast &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-[120] max-w-sm animate-in fade-in slide-in-from-bottom-3 duration-200">
            <div
              className={`flex items-start gap-3 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-md ${
                toast.level === 'success'
                  ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
                  : 'bg-red-950/95 border-red-500/40 text-red-100'
              }`}
            >
              {toast.level === 'success' ? (
                <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" weight="fill" />
              ) : (
                <WarningCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" weight="fill" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-display font-bold">{toast.title}</div>
                <div className="text-xs opacity-90 mt-0.5 leading-snug">{toast.message}</div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-current opacity-70 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
