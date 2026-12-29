import {
  KudosReviewQueueResponse,
  MemberNoteCategory,
  MemberNoteItem,
  MemberNotesListResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface CreateMemberNotePayload {
  category: MemberNoteCategory;
  title?: string | null;
  body: string;
  is_pinned?: boolean;
}

export interface UpdateMemberNotePayload {
  category?: MemberNoteCategory;
  title?: string | null;
  body?: string;
  is_pinned?: boolean;
}

export interface ApproveMemberNotePayload {
  title?: string | null;
  body?: string;
  is_pinned?: boolean;
  xp_bonus?: number;
}

export interface MemberNoteMutationResponse {
  success: boolean;
  status?: string;
  message?: string;
  note: MemberNoteItem;
}

export async function fetchMemberNotes(
  baseUrl: string,
  memberId: number,
  params?: {
    category?: MemberNoteCategory | 'all';
    status?: 'active' | 'pending_review' | 'approved' | 'rejected' | 'hidden' | 'deleted' | 'audit';
    pinned_only?: boolean;
    include_deleted?: boolean;
    search?: string;
  },
  token?: string
): Promise<MemberNotesListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = new URLSearchParams();
  if (params?.category && params.category !== 'all') {
    query.set('category', params.category);
  }
  if (params?.status) {
    query.set('status', params.status);
  }
  if (params?.pinned_only) {
    query.set('pinned_only', '1');
  }
  if (params?.include_deleted) {
    query.set('include_deleted', '1');
  }
  if (params?.search && params.search.trim()) {
    query.set('search', params.search.trim());
  }
  const qs = query.toString() ? `?${query.toString()}` : '';
  return await sendPortalApiRequest<MemberNotesListResponse>(
    `${cleanBase}/roster/${memberId}/notes${qs}`,
    'GET',
    undefined,
    token
  );
}

export async function createMemberNote(
  baseUrl: string,
  memberId: number,
  payload: CreateMemberNotePayload,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/roster/${memberId}/notes`,
    'POST',
    payload,
    token
  );
}

export async function updateMemberNote(
  baseUrl: string,
  noteId: number,
  payload: UpdateMemberNotePayload,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}`,
    'PATCH',
    payload,
    token
  );
}

export async function toggleMemberNotePin(
  baseUrl: string,
  noteId: number,
  isPinned: boolean,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}/pin`,
    'POST',
    { is_pinned: isPinned },
    token
  );
}

export async function approveMemberNote(
  baseUrl: string,
  noteId: number,
  payload?: ApproveMemberNotePayload,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}/approve`,
    'POST',
    payload || {},
    token
  );
}

export async function rejectMemberNote(
  baseUrl: string,
  noteId: number,
  rejectionReason?: string | null,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}/reject`,
    'POST',
    { rejection_reason: rejectionReason || null },
    token
  );
}

export async function vetoMemberNote(
  baseUrl: string,
  noteId: number,
  vetoReason?: string | null,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}/veto`,
    'POST',
    { veto_reason: vetoReason || null },
    token
  );
}

export async function restoreMemberNote(
  baseUrl: string,
  noteId: number,
  token?: string
): Promise<MemberNoteMutationResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<MemberNoteMutationResponse>(
    `${cleanBase}/member-notes/${noteId}/restore`,
    'POST',
    {},
    token
  );
}

export async function deleteMemberNote(
  baseUrl: string,
  noteId: number,
  token?: string
): Promise<{ success: boolean }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean }>(
    `${cleanBase}/member-notes/${noteId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function purgeMemberNote(
  baseUrl: string,
  noteId: number,
  token?: string
): Promise<{ success: boolean; purged_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; purged_id: number }>(
    `${cleanBase}/member-notes/${noteId}/purge`,
    'DELETE',
    undefined,
    token
  );
}

export interface MentionableStaffItem {
  id: number;
  name: string;
  callsign: string;
  rank?: string | null;
  role_label: string;
}

export async function fetchMentionableStaff(
  baseUrl: string,
  token?: string
): Promise<MentionableStaffItem[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const res = await sendPortalApiRequest<{ success: boolean; staff: MentionableStaffItem[] }>(
    `${cleanBase}/member-notes/mentionable-staff`,
    'GET',
    undefined,
    token
  );
  return res.staff || [];
}

export async function createMemberNoteComment(
  baseUrl: string,
  noteId: number,
  payload: { body: string; mentioned_user_ids: number[] },
  token?: string
): Promise<{ success: boolean; comment: import('../types').MemberNoteComment }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/member-notes/${noteId}/comments`,
    'POST',
    payload,
    token
  );
}

export async function updateMemberNoteComment(
  baseUrl: string,
  commentId: number,
  payload: { body: string; mentioned_user_ids: number[] },
  token?: string
): Promise<{ success: boolean; comment: import('../types').MemberNoteComment }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/member-note-comments/${commentId}`,
    'PATCH',
    payload,
    token
  );
}

export async function deleteMemberNoteComment(
  baseUrl: string,
  commentId: number,
  token?: string
): Promise<{ success: boolean; deleted_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/member-note-comments/${commentId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function fetchKudosReviewQueue(
  baseUrl: string,
  params?: {
    tab?: 'pending' | 'vetoed' | 'rejected' | 'deleted' | 'all_audit';
    category?: MemberNoteCategory | 'all';
    search?: string;
  },
  token?: string
): Promise<KudosReviewQueueResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const query = new URLSearchParams();
  if (params?.tab) {
    query.set('tab', params.tab);
  }
  if (params?.category && params.category !== 'all') {
    query.set('category', params.category);
  }
  if (params?.search && params.search.trim()) {
    query.set('search', params.search.trim());
  }
  const qs = query.toString() ? `?${query.toString()}` : '';
  return await sendPortalApiRequest<KudosReviewQueueResponse>(
    `${cleanBase}/member-notes/queue${qs}`,
    'GET',
    undefined,
    token
  );
}

export async function fetchPendingKudosCount(
  baseUrl: string,
  token?: string
): Promise<{ success: boolean; pending_count: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<{ success: boolean; pending_count: number }>(
    `${cleanBase}/member-notes/pending-count`,
    'GET',
    undefined,
    token
  );
}
