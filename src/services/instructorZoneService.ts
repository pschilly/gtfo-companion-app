import { normalizePortalCdnUrl } from '../data/portalData';
import {
  InstructorZoneAirframeItem,
  InstructorZoneAirframeTrainee,
  InstructorZoneInstructor,
  InstructorZoneMemberRow,
  InstructorZonePinnedStudent,
  InstructorZoneQualificationItem,
  InstructorZoneQualificationTrainee,
  InstructorZoneReportResponse,
  InstructorZoneTraineeBase,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

function normalizeOptionalCdnUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const normalized = normalizePortalCdnUrl(url, '');
  return normalized || null;
}

function normalizeTraineeBase<T extends InstructorZoneTraineeBase>(item: T): T {
  return {
    ...item,
    avatar_url: normalizeOptionalCdnUrl(item.avatar_url),
    insignia_url: normalizeOptionalCdnUrl(item.insignia_url),
  };
}

function normalizeMemberRow<T extends InstructorZoneMemberRow>(member: T): T {
  return {
    ...normalizeTraineeBase(member),
    in_training_airframes: (member.in_training_airframes || []).map((af) => ({
      ...af,
      image_url: normalizeOptionalCdnUrl(af.image_url),
    })),
    tracked_qualifications: member.tracked_qualifications || [],
  };
}

function normalizeInstructor(item: InstructorZoneInstructor): InstructorZoneInstructor {
  return {
    ...item,
    avatar_url: normalizeOptionalCdnUrl(item.avatar_url),
  };
}

/**
 * Fetch the S3 Instructor Zone training demand report (in-training airframes,
 * interested pilots, endorsed instructors, tracked qualifications, and pinned Tracked Students).
 */
export async function fetchInstructorZoneReport(
  baseUrl: string,
  token?: string
): Promise<InstructorZoneReportResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/instructor-zone/report`;

  const res = await sendPortalApiRequest<InstructorZoneReportResponse>(
    endpoint,
    'GET',
    undefined,
    token
  );

  const airframes: InstructorZoneAirframeItem[] = (res.airframes || []).map((af) => ({
    ...af,
    image_url: normalizeOptionalCdnUrl(af.image_url),
    instructors: (af.instructors || []).map(normalizeInstructor),
    trainees: (af.trainees || []).map((t): InstructorZoneAirframeTrainee => normalizeTraineeBase(t)),
  }));

  const qualifications: InstructorZoneQualificationItem[] = (res.qualifications || []).map(
    (qual) => ({
      ...qual,
      trainees: (qual.trainees || []).map((t): InstructorZoneQualificationTrainee =>
        normalizeTraineeBase(t)
      ),
    })
  );

  const trainees: InstructorZoneMemberRow[] = (res.trainees || []).map((member) =>
    normalizeMemberRow(member)
  );

  const pinned_students: InstructorZonePinnedStudent[] = (res.pinned_students || []).map((pin) =>
    normalizeMemberRow(pin)
  );

  return {
    ...res,
    airframes,
    qualifications,
    trainees,
    pinned_students,
    pinned_student_ids: res.pinned_student_ids || pinned_students.map((p) => p.id),
  };
}

/**
 * Pin a student to the authenticated instructor's Tracked Students list.
 */
export async function pinInstructorZoneStudent(
  baseUrl: string,
  studentId: number,
  note?: string | null,
  token?: string
): Promise<{ success: boolean; pinned: boolean; pin: InstructorZonePinnedStudent }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const body = note !== undefined ? { note } : {};
  const res = await sendPortalApiRequest<{
    success: boolean;
    pinned: boolean;
    pin: InstructorZonePinnedStudent;
  }>(`${cleanBase}/instructor-zone/pins/${studentId}`, 'POST', body, token);

  return {
    ...res,
    pin: normalizeMemberRow(res.pin),
  };
}

/**
 * Update the personal focus note for a student on the instructor's Tracked Students list.
 */
export async function updateInstructorZonePinNote(
  baseUrl: string,
  studentId: number,
  note: string | null,
  token?: string
): Promise<{ success: boolean; pin: InstructorZonePinnedStudent }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const res = await sendPortalApiRequest<{
    success: boolean;
    pin: InstructorZonePinnedStudent;
  }>(`${cleanBase}/instructor-zone/pins/${studentId}`, 'PATCH', { note }, token);

  return {
    ...res,
    pin: normalizeMemberRow(res.pin),
  };
}

/**
 * Remove a student from the authenticated instructor's Tracked Students list.
 */
export async function unpinInstructorZoneStudent(
  baseUrl: string,
  studentId: number,
  token?: string
): Promise<{ success: boolean; pinned: boolean; student_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; pinned: boolean; student_id: number }>(
    `${cleanBase}/instructor-zone/pins/${studentId}`,
    'DELETE',
    undefined,
    token
  );
}
