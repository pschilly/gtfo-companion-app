import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface LessonPlanUserRef {
  id: number;
  name: string;
  callsign: string;
  avatar_url: string | null;
}

export interface LessonPlanAirframeRef {
  id: number;
  name: string;
  abbreviation: string;
  image_url?: string | null;
}

export interface LessonPlanCertificateRef {
  id: number;
  code: string;
  name: string;
  slug: string;
}

export interface LessonPlanPage {
  id: number | null;
  sort_order: number;
  title: string;
  content_markdown: string;
  content_json?: Record<string, unknown> | null;
  instructor_notes_markdown?: string | null;
  instructor_notes_json?: Record<string, unknown> | null;
  estimated_duration_minutes: number | null;
}

export interface LessonPlanPublicItem {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  estimated_duration_minutes: number | null;
  version_number: number;
  change_summary: string | null;
  pages_count?: number;
  published_at: string | null;
  updated_at: string | null;
  author: LessonPlanUserRef | null;
  published_by: LessonPlanUserRef | null;
  airframes: LessonPlanAirframeRef[];
  certificates: LessonPlanCertificateRef[];
  content_markdown?: string;
  pages?: LessonPlanPage[];
}

export interface LessonPlanPermissions {
  can_view_published: boolean;
  can_view_drafts: boolean;
  can_create_draft: boolean;
  can_edit_draft: boolean;
  can_comment: boolean;
  can_submit_for_review: boolean;
  can_publish: boolean;
  can_request_changes: boolean;
  can_archive: boolean;
  can_delete: boolean;
  can_manage_public_link: boolean;
  can_upload_media: boolean;
}

export interface LessonPlanRevision {
  id: number;
  lesson_plan_id: number;
  version_number: number | null;
  title: string;
  summary: string | null;
  estimated_duration_minutes: number | null;
  change_summary: string | null;
  state: 'draft' | 'pending_review' | 'published' | 'superseded';
  review_feedback: string | null;
  author: LessonPlanUserRef | null;
  reviewer: LessonPlanUserRef | null;
  reviewed_at: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  content_markdown?: string;
  instructor_notes_markdown?: string | null;
  pages?: LessonPlanPage[];
}

export interface LessonPlanComment {
  id: number;
  lesson_plan_id: number;
  revision_id: number;
  page_id: number | null;
  page_title: string | null;
  parent_id: number | null;
  body: string;
  anchor_quote: string | null;
  anchor_start: number | null;
  anchor_end: number | null;
  anchor_line: number | null;
  anchor_field: 'content' | 'instructor_notes';
  author: LessonPlanUserRef | null;
  resolved_at: string | null;
  resolved_by: LessonPlanUserRef | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface LessonPlanManageSummary {
  id: number;
  slug: string;
  status: 'draft' | 'pending_review' | 'published' | 'archived';
  current_version: number;
  has_unpublished_draft: boolean;
  draft_state: 'draft' | 'pending_review' | null;
  title: string;
  summary: string | null;
  estimated_duration_minutes: number | null;
  unresolved_comments_count: number;
  public_share_enabled: boolean;
  public_share_token: string | null;
  published_at: string | null;
  submitted_for_review_at: string | null;
  archived_at: string | null;
  updated_at: string | null;
  creator: LessonPlanUserRef | null;
  updater: LessonPlanUserRef | null;
  publisher: LessonPlanUserRef | null;
  airframes: LessonPlanAirframeRef[];
  certificates: LessonPlanCertificateRef[];
}

export interface LessonPlanManageDetail extends LessonPlanManageSummary {
  public_share_created_at: string | null;
  published_revision: LessonPlanRevision | null;
  draft_revision: LessonPlanRevision | null;
  revisions: LessonPlanRevision[];
  comments_revision_id: number | null;
  comments: LessonPlanComment[];
}

export interface LessonPlanManageListResponse {
  success: boolean;
  lessons: LessonPlanManageSummary[];
  counts: {
    all: number;
    draft: number;
    pending_review: number;
    published: number;
    has_draft: number;
    archived: number;
  };
  permissions: LessonPlanPermissions;
  airframe_options: LessonPlanAirframeRef[];
  certificate_options: LessonPlanCertificateRef[];
}

export interface LessonPlanSavePayload {
  title: string;
  summary?: string | null;
  content_markdown?: string;
  instructor_notes_markdown?: string | null;
  estimated_duration_minutes?: number | null;
  change_summary?: string | null;
  pages?: Array<{
    id?: number | null;
    title: string;
    content_markdown: string;
    content_json?: Record<string, unknown> | null;
    instructor_notes_markdown?: string | null;
    instructor_notes_json?: Record<string, unknown> | null;
    estimated_duration_minutes?: number | null;
  }>;
  airframe_ids?: number[];
  certificate_ids?: number[];
}

export interface UploadedMediaResult {
  id: number;
  url: string;
  kind: 'image' | 'video';
  mime_type: string;
  size_bytes: number;
  original_name: string;
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadCompanionMedia(
  baseUrl: string,
  file: File,
  scope: 'lesson_plans' | 'announcements' | 'general' | 'efb_pages',
  portalToken?: string
): Promise<UploadedMediaResult> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const fileDataUrl = await fileToDataUrl(file);
  const data = await sendPortalApiRequest<{ success: boolean; media: UploadedMediaResult }>(
    `${cleanBase}/media/upload`,
    'POST',
    {
      file_data_url: fileDataUrl,
      filename: file.name,
      scope,
    },
    portalToken
  );
  return data.media;
}

export async function fetchPublishedLessonPlans(
  baseUrl: string,
  portalToken?: string,
  params?: { airframe_id?: number; certificate_id?: number; search?: string }
): Promise<LessonPlanPublicItem[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = new URLSearchParams();
  if (params?.airframe_id) qs.set('airframe_id', String(params.airframe_id));
  if (params?.certificate_id) qs.set('certificate_id', String(params.certificate_id));
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString() ? `?${qs.toString()}` : '';

  const data = await sendPortalApiRequest<{ lessons: LessonPlanPublicItem[] }>(
    `${cleanBase}/lesson-plans${query}`,
    'GET',
    undefined,
    portalToken
  );
  return data.lessons || [];
}

export async function fetchPublishedLessonPlan(
  baseUrl: string,
  slugOrId: string | number,
  portalToken?: string
): Promise<LessonPlanPublicItem> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const data = await sendPortalApiRequest<{ lesson: LessonPlanPublicItem }>(
    `${cleanBase}/lesson-plans/${encodeURIComponent(String(slugOrId))}`,
    'GET',
    undefined,
    portalToken
  );
  return data.lesson;
}

export async function fetchManageLessonPlans(
  baseUrl: string,
  portalToken?: string,
  params?: { status?: string; airframe_id?: number; certificate_id?: number; search?: string }
): Promise<LessonPlanManageListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.airframe_id) qs.set('airframe_id', String(params.airframe_id));
  if (params?.certificate_id) qs.set('certificate_id', String(params.certificate_id));
  if (params?.search) qs.set('search', params.search);
  const query = qs.toString() ? `?${qs.toString()}` : '';

  return await sendPortalApiRequest<LessonPlanManageListResponse>(
    `${cleanBase}/instructor-zone/lesson-plans${query}`,
    'GET',
    undefined,
    portalToken
  );
}

export async function fetchManageLessonPlan(
  baseUrl: string,
  id: number,
  portalToken?: string,
  revisionId?: number
): Promise<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = revisionId ? `?revision_id=${revisionId}` : '';
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}${query}`,
    'GET',
    undefined,
    portalToken
  );
}

export async function createLessonPlan(
  baseUrl: string,
  payload: LessonPlanSavePayload,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }>(
    `${cleanBase}/instructor-zone/lesson-plans`,
    'POST',
    payload,
    portalToken
  );
}

export async function updateLessonPlan(
  baseUrl: string,
  id: number,
  payload: Partial<LessonPlanSavePayload>,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail; permissions: LessonPlanPermissions }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}`,
    'PUT',
    payload,
    portalToken
  );
}

export async function submitLessonPlanForReview(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/submit-review`,
    'POST',
    undefined,
    portalToken
  );
}

export async function requestLessonPlanChanges(
  baseUrl: string,
  id: number,
  feedback: string,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/request-changes`,
    'POST',
    { feedback },
    portalToken
  );
}

export async function publishLessonPlan(
  baseUrl: string,
  id: number,
  changeSummary?: string,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/publish`,
    'POST',
    { change_summary: changeSummary || undefined },
    portalToken
  );
}

export async function discardLessonPlanDraft(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/discard-draft`,
    'POST',
    undefined,
    portalToken
  );
}

export async function restoreLessonPlanRevision(
  baseUrl: string,
  id: number,
  revisionId: number,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/revisions/${revisionId}/restore`,
    'POST',
    undefined,
    portalToken
  );
}

export async function archiveLessonPlan(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/archive`,
    'POST',
    undefined,
    portalToken
  );
}

export async function unarchiveLessonPlan(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<{ lesson: LessonPlanManageDetail }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ lesson: LessonPlanManageDetail }>(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/unarchive`,
    'POST',
    undefined,
    portalToken
  );
}

export async function deleteLessonPlan(
  baseUrl: string,
  id: number,
  portalToken?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(
    `${cleanBase}/instructor-zone/lesson-plans/${id}`,
    'DELETE',
    undefined,
    portalToken
  );
}

export async function updateLessonPlanPublicLink(
  baseUrl: string,
  id: number,
  action: 'enable' | 'disable' | 'regenerate',
  portalToken?: string
): Promise<{
  public_share_enabled: boolean;
  public_share_token: string | null;
  public_share_created_at: string | null;
}> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/instructor-zone/lesson-plans/${id}/public-link`,
    'POST',
    { action },
    portalToken
  );
}

export async function createLessonPlanComment(
  baseUrl: string,
  lessonPlanId: number,
  payload: {
    revision_id?: number;
    page_id?: number | null;
    parent_id?: number | null;
    body: string;
    anchor_quote?: string | null;
    anchor_start?: number | null;
    anchor_end?: number | null;
    anchor_line?: number | null;
    anchor_field?: 'content' | 'instructor_notes';
  },
  portalToken?: string
): Promise<LessonPlanComment> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const data = await sendPortalApiRequest<{ comment: LessonPlanComment }>(
    `${cleanBase}/instructor-zone/lesson-plans/${lessonPlanId}/comments`,
    'POST',
    payload,
    portalToken
  );
  return data.comment;
}

export async function toggleResolveLessonPlanComment(
  baseUrl: string,
  lessonPlanId: number,
  commentId: number,
  portalToken?: string
): Promise<LessonPlanComment> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const data = await sendPortalApiRequest<{ comment: LessonPlanComment }>(
    `${cleanBase}/instructor-zone/lesson-plans/${lessonPlanId}/comments/${commentId}/resolve`,
    'POST',
    undefined,
    portalToken
  );
  return data.comment;
}

export async function deleteLessonPlanComment(
  baseUrl: string,
  lessonPlanId: number,
  commentId: number,
  portalToken?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(
    `${cleanBase}/instructor-zone/lesson-plans/${lessonPlanId}/comments/${commentId}`,
    'DELETE',
    undefined,
    portalToken
  );
}
