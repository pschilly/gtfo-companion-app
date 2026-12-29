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
  default_evaluation_template?: EvaluationTemplateMetric[];
  permissions: {
    can_create: boolean;
    can_update: boolean;
    can_delete: boolean;
    can_manage: boolean;
  };
}

export interface EvaluationTemplateMetric {
  id?: string;
  category?: string | null;
  metric: string;
  required?: boolean;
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
  in_training_discord_role?: string | null;
  badge_data_url?: string | null;
  remove_badge?: boolean;
  instructor_badge_data_url?: string | null;
  remove_instructor_badge?: boolean;
  xo_badge_data_url?: string | null;
  remove_xo_badge?: boolean;
  co_badge_data_url?: string | null;
  remove_co_badge?: boolean;
  badge_location?: 'above' | 'below';
  badge_alignment?: 'left' | 'center' | 'right';
  badge_precedence?: number;
  sort_order?: number;
  requirements: Array<{ skill: string; benchmarks: string }>;
  evaluation_template?: EvaluationTemplateMetric[] | null;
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

export async function updateDefaultEvaluationTemplate(
  portalBaseUrl: string,
  evaluationTemplate: EvaluationTemplateMetric[],
  token?: string
): Promise<{ success: boolean; default_evaluation_template: EvaluationTemplateMetric[] }> {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  return await sendPortalApiRequest(
    `${base}/qualifications/default-evaluation-template`,
    'PUT',
    { evaluation_template: evaluationTemplate },
    token
  );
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
