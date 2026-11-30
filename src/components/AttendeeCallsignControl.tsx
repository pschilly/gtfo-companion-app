import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowsClockwise, Check, PencilSimple, X } from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { updateCalendarAttendeeCallsign } from '../services/calendarService';
import { CalendarEventItem, CalendarEventType } from '../types';

interface AttendeeCallsignControlProps {
  eventType: CalendarEventType;
  sortieId: number;
  attendeeId: number;
  pilotName: string;
  currentCallsign?: string | null;
  canManage: boolean;
  isOpfor?: boolean;
  isAbsent?: boolean;
  onSaved?: (newCallsign: string, updatedEvent?: CalendarEventItem) => void | Promise<void>;
}

/**
 * Displays an attendee's flight callsign badge and, when permitted (council,
 * squadron leadership, or training lead), allows inline editing and saving.
 */
export const AttendeeCallsignControl: React.FC<AttendeeCallsignControlProps> = ({
  eventType,
  sortieId,
  attendeeId,
  pilotName,
  currentCallsign,
  canManage,
  isOpfor = false,
  isAbsent = false,
  onSaved,
}) => {
  const { settings, userSession } = useApp();
  const [isEditing, setIsEditing] = useState(false);
  const [draftCallsign, setDraftCallsign] = useState(currentCallsign || '');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const datalistId = useId();

  useEffect(() => {
    if (!isEditing) {
      setDraftCallsign(currentCallsign || '');
      setErrorMsg(null);
    }
  }, [currentCallsign, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const callsignSuggestions = useMemo(() => {
    const raw = (currentCallsign || '').trim();
    const match = raw.match(/^(.+?)\s+\d+\s*-\s*\d+$/);
    const base = (match ? match[1] : raw).trim();
    if (!base) return [];

    const options: string[] = [];
    for (let flight = 1; flight <= 2; flight++) {
      for (let pos = 1; pos <= 4; pos++) {
        options.push(`${base} ${flight}-${pos}`);
      }
    }
    return options;
  }, [currentCallsign]);

  const handleOpenEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDraftCallsign(currentCallsign || '');
    setErrorMsg(null);
    setIsEditing(true);
  };

  const handleCancel = (e?: React.SyntheticEvent) => {
    e?.stopPropagation();
    setIsEditing(false);
    setDraftCallsign(currentCallsign || '');
    setErrorMsg(null);
  };

  const handleSave = async () => {
    const clean = draftCallsign.trim().replace(/\s+/g, ' ');
    if (!clean) {
      setErrorMsg('Enter a callsign (e.g. Logan 1-1)');
      return;
    }

    const discordId = userSession?.id ? String(userSession.id) : '';
    if (!discordId) {
      setErrorMsg('Sign in required to edit callsigns.');
      return;
    }

    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    if (!baseUrl) {
      setErrorMsg('Portal API URL is not configured.');
      return;
    }

    if (!attendeeId || !sortieId) {
      setErrorMsg('Missing sortie attendee ID.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await updateCalendarAttendeeCallsign(
        baseUrl,
        eventType,
        sortieId,
        attendeeId,
        {
          discord_id: discordId,
          callsign: clean,
        },
        userSession?.accessToken
      );

      if (!res.success) {
        throw new Error(res.message || 'Unable to save flight callsign.');
      }

      const savedCs = res.flight_callsign || clean;
      setIsEditing(false);
      setDraftCallsign(savedCs);
      if (onSaved) {
        await onSaved(savedCs, res.event);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to save callsign.';
      setErrorMsg(msg);
    } finally {
      setIsSaving(false);
    }
  };

  if (!canManage || !attendeeId) {
    if (!currentCallsign) return null;
    return (
      <span
        className={`px-2 py-0.5 rounded font-mono font-bold text-[11px] border ${
          isAbsent
            ? 'bg-stone-800/40 border-stone-700/50 text-stone-500 line-through'
            : isOpfor
              ? 'bg-red-500/20 border-red-500/40 text-red-200'
              : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
        }`}
      >
        {currentCallsign}
      </span>
    );
  }

  if (isEditing) {
    return (
      <div
        className="inline-flex flex-col gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inline-flex items-center gap-1">
          <input
            ref={inputRef}
            type="text"
            list={callsignSuggestions.length > 0 ? datalistId : undefined}
            value={draftCallsign}
            disabled={isSaving}
            maxLength={64}
            placeholder="e.g. Logan 1-1"
            aria-label={`Flight callsign for ${pilotName}`}
            onChange={(e) => setDraftCallsign(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSave();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                handleCancel();
              }
            }}
            className="w-36 px-2 py-0.5 rounded bg-stone-950 border border-amber-500/70 text-[11px] font-mono font-semibold text-amber-200 focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          {callsignSuggestions.length > 0 && (
            <datalist id={datalistId}>
              {callsignSuggestions.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
          )}
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSave()}
            title="Save callsign"
            className="p-1 rounded bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/40 text-emerald-300 disabled:opacity-50 cursor-pointer"
          >
            {isSaving ? (
              <ArrowsClockwise className="w-3 h-3 animate-spin" />
            ) : (
              <Check className="w-3 h-3" weight="bold" />
            )}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleCancel}
            title="Cancel"
            className="p-1 rounded bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 disabled:opacity-50 cursor-pointer"
          >
            <X className="w-3 h-3" weight="bold" />
          </button>
        </div>
        {errorMsg && (
          <span className="text-[10px] text-rose-400 font-medium">{errorMsg}</span>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleOpenEdit}
      title="Change flight callsign"
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-mono font-bold text-[11px] border transition-colors cursor-pointer ${
        isAbsent
          ? 'bg-stone-800/40 border-stone-700/50 text-stone-400 hover:text-stone-200'
          : isOpfor
            ? 'bg-red-500/20 hover:bg-red-500/35 border-red-500/40 hover:border-red-400/70 text-red-200'
            : 'bg-amber-500/15 hover:bg-amber-500/30 border-amber-500/40 hover:border-amber-400/70 text-amber-300'
      }`}
    >
      <span className={isAbsent ? 'line-through' : ''}>
        {currentCallsign || '+ Callsign'}
      </span>
      <PencilSimple className="w-3 h-3 opacity-75 shrink-0" />
    </button>
  );
};
