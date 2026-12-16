import { normalizePortalCdnUrl } from '../data/portalData';
import {
  InstructorZoneAirframeItem,
  InstructorZoneAirframeTrainee,
  InstructorZoneInstructor,
  InstructorZoneMemberRow,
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

function normalizeInstructor(item: InstructorZoneInstructor): InstructorZoneInstructor {
  return {
    ...item,
    avatar_url: normalizeOptionalCdnUrl(item.avatar_url),
  };
}

/**
 * Fetch the S3 Instructor Zone training demand report (in-training airframes,
 * interested pilots, endorsed instructors, and tracked qualifications).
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

  const trainees: InstructorZoneMemberRow[] = (res.trainees || []).map((member) => ({
    ...normalizeTraineeBase(member),
    in_training_airframes: (member.in_training_airframes || []).map((af) => ({
      ...af,
      image_url: normalizeOptionalCdnUrl(af.image_url),
    })),
    tracked_qualifications: member.tracked_qualifications || [],
  }));

  return {
    ...res,
    airframes,
    qualifications,
    trainees,
  };
}
