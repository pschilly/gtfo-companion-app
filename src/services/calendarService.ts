import { invoke } from '@tauri-apps/api/core';
import {
  CalendarDiscordOptionsResponse,
  CalendarEventAttendancePayload,
  CalendarEventCategory,
  CalendarEventItem,
  CalendarEventsResponse,
  CalendarEventType,
  CalendarEventWritePayload,
  CalendarRsvpOptions,
  CalendarRsvpResponse,
  SortieCheckInResponse,
  SubmitCalendarCompletePayload,
  UpcomingCheckInsResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, sendPortalApiRequest } from './tauriBridge';

export interface FetchCalendarEventsOptions {
  year?: number;
  month?: number;
  start?: string;
  end?: string;
  type?: 'all' | 'campaign' | 'training' | 'event' | CalendarEventCategory;
  discord_id?: string;
}

/**
 * GET /api/v1/companion/calendar
 * Fetches both Campaign Sorties and Training Sorties for the given month/year.
 */
export async function fetchCalendarEvents(
  baseUrl: string,
  options: FetchCalendarEventsOptions = {},
  token?: string
): Promise<CalendarEventsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams();

  if (options.year !== undefined) params.set('year', String(options.year));
  if (options.month !== undefined) params.set('month', String(options.month));
  if (options.start) params.set('start', options.start);
  if (options.end) params.set('end', options.end);
  if (options.type && options.type !== 'all') params.set('type', options.type);
  if (options.discord_id) params.set('discord_id', options.discord_id);

  const query = params.toString() ? `?${params.toString()}` : '';
  const endpoint = `${cleanBase}/calendar${query}`;

  let lastError: unknown = null;

  if (isTauriRuntime()) {
    try {
      const res = await invoke<CalendarEventsResponse>('fetch_portal_api', {
        endpointUrl: endpoint,
        accessToken: token || null,
      });
      if (res && Array.isArray(res.events)) {
        return res;
      }
    } catch (err) {
      lastError = err;
      console.warn('Native fetch calendar events failed, trying fallback:', err);
    }
  }

  try {
    const res = await sendPortalApiRequest<CalendarEventsResponse>(
      endpoint,
      'GET',
      undefined,
      token
    );
    if (res && Array.isArray(res.events)) {
      return res;
    }
  } catch (err) {
    lastError = err;
    console.warn('Fetch calendar events HTTP error:', err);
  }

  const errMsg =
    lastError instanceof Error
      ? lastError.message
      : lastError
      ? String(lastError)
      : 'Empty or invalid calendar response from portal.';

  throw new Error(`${errMsg} (${endpoint})`);
}

/**
 * GET /api/v1/companion/calendar/{type}/{id}
 */
export async function fetchCalendarEventDetail(
  baseUrl: string,
  type: CalendarEventType,
  id: number,
  discordId?: string,
  token?: string
): Promise<{ event: CalendarEventItem; rsvp_options?: CalendarRsvpOptions }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = discordId ? `?discord_id=${encodeURIComponent(discordId)}` : '';
  const endpoint = `${cleanBase}/calendar/${encodeURIComponent(type)}/${id}${query}`;

  return await sendPortalApiRequest<{ event: CalendarEventItem; rsvp_options?: CalendarRsvpOptions }>(
    endpoint,
    'GET',
    undefined,
    token
  );
}

export interface SubmitCalendarRsvpPayload {
  discord_id: string;
  action: 'attend' | 'cancel';
  airframe_id?: number | null;
  role?: string;
  is_opfor?: boolean;
  callsign?: string | null;
  notes?: string | null;
}

/**
 * POST /api/v1/companion/calendar/{type}/{id}/rsvp
 */
export async function submitCalendarEventRsvp(
  baseUrl: string,
  type: CalendarEventType,
  id: number,
  payload: SubmitCalendarRsvpPayload,
  token?: string
): Promise<CalendarRsvpResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/calendar/${encodeURIComponent(type)}/${id}/rsvp`;

  return await sendPortalApiRequest<CalendarRsvpResponse>(
    endpoint,
    'POST',
    payload,
    token
  );
}

/**
 * POST /api/v1/companion/calendar/{type}/{id}/complete
 * Completes a campaign or training sortie, records attendance and last-minute augmentees,
 * logs losses/debrief remarks, awards XP, and publishes the AAR to Discord.
 */
export async function submitCalendarEventComplete(
  baseUrl: string,
  type: CalendarEventType,
  id: number,
  payload: SubmitCalendarCompletePayload,
  token?: string
): Promise<{ success: boolean; message: string; event?: CalendarEventItem }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/calendar/${encodeURIComponent(type)}/${id}/complete`;

  return await sendPortalApiRequest<{ success: boolean; message: string; event?: CalendarEventItem }>(
    endpoint,
    'POST',
    payload,
    token
  );
}

export interface UpdateCalendarAttendeeCallsignPayload {
  discord_id: string;
  callsign: string;
}

export interface UpdateCalendarAttendeeCallsignResponse {
  success: boolean;
  message?: string;
  attendee_id?: number;
  flight_callsign?: string;
  event?: CalendarEventItem;
}

/**
 * PATCH /api/v1/companion/calendar/{type}/{id}/attendees/{attendeeId}/callsign
 * Allows admins, council, squadron leadership, and training leads to update an RSVP callsign.
 */
export async function updateCalendarAttendeeCallsign(
  baseUrl: string,
  type: CalendarEventType,
  sortieId: number,
  attendeeId: number,
  payload: UpdateCalendarAttendeeCallsignPayload,
  token?: string
): Promise<UpdateCalendarAttendeeCallsignResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/calendar/${encodeURIComponent(type)}/${sortieId}/attendees/${attendeeId}/callsign`;

  return await sendPortalApiRequest<UpdateCalendarAttendeeCallsignResponse>(
    endpoint,
    'PATCH',
    payload,
    token
  );
}

/**
 * GET /api/v1/companion/calendar/discord-options
 */
export async function fetchCalendarDiscordOptions(
  baseUrl: string,
  token?: string,
  discordId?: string
): Promise<CalendarDiscordOptionsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = discordId ? `?discord_id=${encodeURIComponent(discordId)}` : '';
  return await sendPortalApiRequest<CalendarDiscordOptionsResponse>(
    `${cleanBase}/calendar/discord-options${query}`,
    'GET',
    undefined,
    token
  );
}

/**
 * POST /api/v1/companion/calendar/events
 */
export async function createCalendarEvent(
  baseUrl: string,
  payload: CalendarEventWritePayload,
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  count: number;
  recurrence_group_id?: string | null;
  event: CalendarEventItem;
  events: CalendarEventItem[];
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/calendar/events`,
    'POST',
    payload,
    token
  );
}

/**
 * PATCH /api/v1/companion/calendar/events/{id}
 */
export async function updateCalendarEvent(
  baseUrl: string,
  id: number,
  payload: Partial<CalendarEventWritePayload>,
  token?: string
): Promise<{
  success: boolean;
  message?: string;
  updated_count: number;
  event: CalendarEventItem;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/calendar/events/${id}`,
    'PATCH',
    payload,
    token
  );
}

/**
 * DELETE /api/v1/companion/calendar/events/{id}
 */
export async function deleteCalendarEvent(
  baseUrl: string,
  id: number,
  scope: 'single' | 'future' | 'series' = 'single',
  token?: string
): Promise<{ success: boolean; deleted_id: number; deleted_count: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = scope !== 'single' ? `?scope=${encodeURIComponent(scope)}` : '';
  return await sendPortalApiRequest(
    `${cleanBase}/calendar/events/${id}${query}`,
    'DELETE',
    undefined,
    token
  );
}

/**
 * POST /api/v1/companion/calendar/events/{id}/attendance
 */
export async function submitCalendarEventAttendance(
  baseUrl: string,
  id: number,
  payload: CalendarEventAttendancePayload,
  token?: string
): Promise<{
  success: boolean;
  message: string;
  xp_reward: number;
  event?: CalendarEventItem;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/calendar/events/${id}/attendance`,
    'POST',
    payload,
    token
  );
}

/**
 * GET /api/v1/companion/upcoming-checkins
 */
export async function fetchUpcomingCheckins(
  baseUrl: string,
  token?: string
): Promise<UpcomingCheckInsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<UpcomingCheckInsResponse>(
    `${cleanBase}/upcoming-checkins`,
    'GET',
    undefined,
    token
  );
}

/**
 * POST /api/v1/companion/events/{type}/{id}/check-in
 */
export async function submitSortieCheckIn(
  baseUrl: string,
  type: 'campaign' | 'training',
  id: number,
  token?: string
): Promise<SortieCheckInResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<SortieCheckInResponse>(
    `${cleanBase}/events/${encodeURIComponent(type)}/${id}/check-in`,
    'POST',
    {},
    token
  );
}
