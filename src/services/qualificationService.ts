import {
  InstructorTopicGroup,
  QualificationAirframeOption,
  QualificationCourse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface QualificationsManageResponse {
  success: boolean;
  qualifications: QualificationCourse[];
  total: number;
  instructor_topics: InstructorTopicGroup[];
  airframe_options: QualificationAirframeOption[];
  permissions: {
    can_create: boolean;
    can_update: boolean;
    can_delete: boolean;
    can_manage: boolean;
  };
}

export interface QualificationMutationPayload {
  code: string;
  name: string;
  description?: string | null;
  xp_value: number;
  support_specialty?: 'ATC' | 'JTAC' | 'GCI' | null;
  airframe_id?: number | null;
  airframe_ids?: number[];
  awards_campaign_airframe: boolean;
  awarded_role?: 'pilot' | 'crew' | 'both' | null;
  sort_order?: number;
  requirements: Array<{ skill: string; benchmarks: string }>;
}

export async function fetchQualificationsFull(
  portalBaseUrl: string,
  token?: string
): Promise<QualificationsManageResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<QualificationsManageResponse>(
    `${base}/qualifications`,
    'GET',
    undefined,
    token
  );
}

export async function createQualification(
  portalBaseUrl: string,
  payload: QualificationMutationPayload,
  token?: string
): Promise<{ success: boolean; qualification: QualificationCourse }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/qualifications`,
    'POST',
    payload,
    token
  );
}

export async function updateQualification(
  portalBaseUrl: string,
  certificateId: number,
  payload: QualificationMutationPayload,
  token?: string
): Promise<{ success: boolean; qualification: QualificationCourse }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/qualifications/${certificateId}`,
    'PUT',
    payload,
    token
  );
}

export async function deleteQualification(
  portalBaseUrl: string,
  certificateId: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/qualifications/${certificateId}`,
    'DELETE',
    undefined,
    token
  );
}

export interface ToggleQualificationTrainingResponse {
  success: boolean;
  pinned: boolean;
  status: string | null;
  certificate_id: number;
  message?: string;
}

export async function toggleQualificationTraining(
  portalBaseUrl: string,
  certificateId: number,
  token?: string
): Promise<ToggleQualificationTrainingResponse> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest<ToggleQualificationTrainingResponse>(
    `${base}/qualifications/${certificateId}/toggle-training`,
    'POST',
    undefined,
    token
  );
}
