import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle,
  MagnifyingGlass,
  Plus,
  Sparkle,
  UserCheck,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { submitCalendarEventAttendance } from '../services/calendarService';
import { fetchTaskForceRoster } from '../services/taskforceService';
import { CalendarEventItem, TaskForceMember } from '../types';

interface CalendarEventAttendancePanelProps {
  event: CalendarEventItem;
  portalBaseUrl: string;
  accessToken?: string;
  onUpdated: (updatedEvent: CalendarEventItem) => void;
}

export const CalendarEventAttendancePanel: React.FC<CalendarEventAttendancePanelProps> = ({
  event,
  portalBaseUrl,
  accessToken,
  onUpdated,
}) => {
  const { taskForceRoster } = useApp();
  const [attendanceMap, setAttendanceMap] = useState<Record<number, boolean>>({});
  const [walkInMembers, setWalkInMembers] = useState<TaskForceMember[]>([]);
  const [fetchedRoster, setFetchedRoster] = useState<TaskForceMember[]>([]);
  const [walkInSearch, setWalkInSearch] = useState('');
  const [isLoadingRoster, setIsLoadingRoster] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const rosterMembers = taskForceRoster.length > 0 ? taskForceRoster : fetchedRoster;

  useEffect(() => {
    const initial: Record<number, boolean> = {};
    (event.attendees || []).forEach((att) => {
      initial[att.id] = att.is_present === true;
    });
    setAttendanceMap(initial);
    setWalkInMembers([]);
    setFeedback(null);
  }, [event.id, event.attendees]);

  useEffect(() => {
    if (taskForceRoster.length > 0) {
      setIsLoadingRoster(false);
      setRosterError(null);
      return;
    }

    let cancelled = false;
    setIsLoadingRoster(true);
    setRosterError(null);

    fetchTaskForceRoster(portalBaseUrl, { tier: 'all' }, accessToken)
      .then((res) => {
        if (!cancelled && Array.isArray(res.members)) {
          setFetchedRoster(res.members);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRosterError(
            err instanceof Error ? err.message : 'Unable to load taskforce roster.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingRoster(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [portalBaseUrl, accessToken, taskForceRoster.length]);

  const existingUserIds = useMemo(() => {
    const ids = new Set<number>();
    (event.attendees || []).forEach((a) => {
      const uid = Number(a.user_id);
      if (Number.isFinite(uid) && uid > 0) {
        ids.add(uid);
      }
    });
    walkInMembers.forEach((m) => {
      const mid = Number(m.id);
      if (Number.isFinite(mid) && mid > 0) {
        ids.add(mid);
      }
    });
    return ids;
  }, [event.attendees, walkInMembers]);

  const walkInCandidates = useMemo(() => {
    const q = walkInSearch.trim().toLowerCase();
    if (!q) return [];
    return rosterMembers
      .filter((m) => {
        const mid = Number(m.id);
        if (!Number.isFinite(mid) || existingUserIds.has(mid)) return false;
        return (
          (m.name || '').toLowerCase().includes(q) ||
          (m.callsign || '').toLowerCase().includes(q) ||
          (m.squadronAbbreviation || '').toLowerCase().includes(q) ||
          (m.squadron || '').toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => (a.callsign || a.name).localeCompare(b.callsign || b.name))
      .slice(0, 8);
  }, [rosterMembers, existingUserIds, walkInSearch]);

  const presentCount = useMemo(() => {
    const rsvpPresent = Object.values(attendanceMap).filter(Boolean).length;
    return rsvpPresent + walkInMembers.length;
  }, [attendanceMap, walkInMembers.length]);

  const xpReward = typeof event.xp_reward === 'number' ? event.xp_reward : 0;

  const handleMarkAll = (value: boolean) => {
    const next: Record<number, boolean> = {};
    (event.attendees || []).forEach((att) => {
      next[att.id] = value;
    });
    setAttendanceMap(next);
  };

  const handleSave = async (finalize: boolean) => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await submitCalendarEventAttendance(
        portalBaseUrl,
        event.id,
        {
          attendance: attendanceMap,
          additional_user_ids: walkInMembers.map((m) => m.id),
          finalize,
        },
        accessToken
      );

      if (res.event) {
        onUpdated(res.event);
      }
      setWalkInMembers([]);
      setWalkInSearch('');
      setFeedback({
        type: 'success',
        message: res.message || 'Attendance recorded.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save event attendance.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-amber-400" weight="duotone" />
          <h4 className="font-display font-bold text-sm text-stone-100">
            Attendance &amp; XP Distribution
          </h4>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-semibold tabular-nums">
          <Sparkle className="w-3 h-3" weight="fill" />
          <span>
            {xpReward === 0 ? '0 XP (No XP)' : `+${xpReward.toLocaleString()} XP / attendee`}
          </span>
        </span>
      </div>

      {feedback && (
        <div
          className={`p-2.5 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200'
              : 'bg-red-500/15 border-red-500/35 text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
          ) : (
            <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* RSVP Roster Checkboxes */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            RSVP Roster ({event.attendees?.length || 0})
          </span>
          {(event.attendees?.length || 0) > 0 && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleMarkAll(true)}
                className="text-[11px] text-emerald-300 hover:text-emerald-200 font-medium cursor-pointer"
              >
                Mark All Present
              </button>
              <span className="text-stone-700">•</span>
              <button
                type="button"
                onClick={() => handleMarkAll(false)}
                className="text-[11px] text-stone-400 hover:text-stone-200 font-medium cursor-pointer"
              >
                Clear All
              </button>
            </div>
          )}
        </div>

        {(event.attendees?.length || 0) === 0 ? (
          <p className="text-xs text-stone-500 py-2">
            No prior RSVPs recorded. You can still add walk-in attendees below.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
            {(event.attendees || []).map((att) => {
              const checked = Boolean(attendanceMap[att.id]);
              return (
                <button
                  key={att.id}
                  type="button"
                  onClick={() =>
                    setAttendanceMap((prev) => ({
                      ...prev,
                      [att.id]: !prev[att.id],
                    }))
                  }
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    checked
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-stone-100'
                      : 'bg-stone-900/90 border-stone-800 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{att.callsign}</div>
                    <div className="text-[10px] text-stone-400 truncate">
                      {att.squadron_abbreviation || 'Taskforce Member'}
                      {att.xp_awarded ? ' • XP Awarded' : ''}
                    </div>
                  </div>
                  <div
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-emerald-500 border-emerald-400 text-stone-950'
                        : 'bg-stone-950 border-stone-700 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" weight="bold" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Walk-In Member */}
      <div className="space-y-2 pt-2 border-t border-stone-800/80">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
          Add Walk-In Attendee
        </label>
        <div className="relative">
          <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={walkInSearch}
            onChange={(e) => setWalkInSearch(e.target.value)}
            placeholder={
              isLoadingRoster ? 'Loading taskforce roster...' : 'Search member to mark present...'
            }
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          />
        </div>

        {walkInCandidates.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {walkInCandidates.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setWalkInMembers((prev) => [...prev, m]);
                  setWalkInSearch('');
                }}
                className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] text-stone-200 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-amber-400" />
                <span>{m.callsign || m.name}</span>
                {m.squadronAbbreviation && (
                  <span className="text-stone-400">({m.squadronAbbreviation})</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          walkInSearch.trim().length > 0 && (
            <p
              className={`text-[11px] px-1 ${
                rosterError ? 'text-red-300' : 'text-stone-400'
              }`}
            >
              {isLoadingRoster
                ? 'Loading taskforce roster...'
                : rosterError || 'No matching members found.'}
            </p>
          )
        )}

        {walkInMembers.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {walkInMembers.map((m) => (
              <span
                key={m.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[11px] font-medium"
              >
                <Users className="w-3 h-3" />
                <span>{m.callsign || m.name} (Walk-In)</span>
                <button
                  type="button"
                  onClick={() =>
                    setWalkInMembers((prev) => prev.filter((item) => item.id !== m.id))
                  }
                  className="text-emerald-300 hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-800/80">
        <span className="text-[11px] text-stone-400 tabular-nums">
          {presentCount} marked present
          {xpReward > 0 && presentCount > 0
            ? ` • ${xpReward.toLocaleString()} XP each (idempotent)`
            : ''}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave(false)}
            className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave(true)}
            className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
          >
            <CheckCircle className="w-3.5 h-3.5" weight="bold" />
            <span>{isSaving ? 'Finalizing...' : 'Save & Finalize Attendance'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
