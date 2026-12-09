import {
  TransferOptionsResponse,
  TransferRequestActionResponse,
  TransferRequestDetailResponse,
  TransferRequestGroupValue,
  TransferRequestListResponse,
  TransferRequestScope,
  TransferRequestType,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface TransferRequestCreatePayload {
  type: TransferRequestType;
  target_squadron_id?: number;
  target_group?: TransferRequestGroupValue;
  user_note?: string;
}

export interface TransferRequestRejectPayload {
  note?: string;
}

function transferRequestsBaseUrl(baseUrl: string): string {
  return `${normalizeCompanionBaseUrl(baseUrl)}/transfer-requests`;
}

function transferRequestUrl(baseUrl: string, requestId: number): string {
  return `${transferRequestsBaseUrl(baseUrl)}/${encodeURIComponent(String(requestId))}`;
}

/**
 * GET /transfer-options — caller's current squadron/group, selectable transfer
 * targets, and whether an active request already exists per type.
 */
export async function fetchTransferOptions(
  baseUrl: string,
  token?: string
): Promise<TransferOptionsResponse> {
  const endpoint = `${normalizeCompanionBaseUrl(baseUrl)}/transfer-options`;
  return await sendPortalApiRequest<TransferOptionsResponse>(endpoint, 'GET', undefined, token);
}

/**
 * GET /transfer-requests?scope=mine|queue|process|all — list transfer requests.
 * scope=mine is the default; queue/process/all are leadership/council scopes
 * and may return 403 for unauthorized callers.
 */
export async function fetchTransferRequests(
  baseUrl: string,
  scope: TransferRequestScope = 'mine',
  token?: string
): Promise<TransferRequestListResponse> {
  const endpoint = `${transferRequestsBaseUrl(baseUrl)}?scope=${encodeURIComponent(scope)}`;
  return await sendPortalApiRequest<TransferRequestListResponse>(endpoint, 'GET', undefined, token);
}

/**
 * GET /transfer-requests/{id} — single request detail.
 */
export async function fetchTransferRequest(
  baseUrl: string,
  requestId: number,
  token?: string
): Promise<TransferRequestDetailResponse> {
  const endpoint = transferRequestUrl(baseUrl, requestId);
  return await sendPortalApiRequest<TransferRequestDetailResponse>(endpoint, 'GET', undefined, token);
}

/**
 * POST /transfer-requests — member submits a new squadron or group transfer
 * request. Server enforces one active request per user per type.
 */
export async function createTransferRequest(
  baseUrl: string,
  payload: TransferRequestCreatePayload,
  token?: string
): Promise<TransferRequestActionResponse> {
  const endpoint = transferRequestsBaseUrl(baseUrl);
  return await sendPortalApiRequest<TransferRequestActionResponse>(endpoint, 'POST', payload, token);
}

/**
 * DELETE /transfer-requests/{id} — member cancels their own active request.
 * Returns 409 when the request is already terminal.
 */
export async function cancelTransferRequest(
  baseUrl: string,
  requestId: number,
  token?: string
): Promise<{ success: boolean }> {
  const endpoint = transferRequestUrl(baseUrl, requestId);
  return await sendPortalApiRequest<{ success: boolean }>(endpoint, 'DELETE', undefined, token);
}

/**
 * POST /transfer-requests/{id}/approve-departing — leadership approves the
 * departing side of a squadron transfer.
 */
export async function approveDepartingTransferRequest(
  baseUrl: string,
  requestId: number,
  token?: string
): Promise<TransferRequestActionResponse> {
  const endpoint = `${transferRequestUrl(baseUrl, requestId)}/approve-departing`;
  return await sendPortalApiRequest<TransferRequestActionResponse>(endpoint, 'POST', undefined, token);
}

/**
 * POST /transfer-requests/{id}/approve-incoming — leadership approves the
 * incoming side of a squadron transfer.
 */
export async function approveIncomingTransferRequest(
  baseUrl: string,
  requestId: number,
  token?: string
): Promise<TransferRequestActionResponse> {
  const endpoint = `${transferRequestUrl(baseUrl, requestId)}/approve-incoming`;
  return await sendPortalApiRequest<TransferRequestActionResponse>(endpoint, 'POST', undefined, token);
}

/**
 * POST /transfer-requests/{id}/reject — council rejects a request with an
 * optional note. Returns 409 when the request is already terminal.
 */
export async function rejectTransferRequest(
  baseUrl: string,
  requestId: number,
  payload: TransferRequestRejectPayload = {},
  token?: string
): Promise<TransferRequestActionResponse> {
  const endpoint = `${transferRequestUrl(baseUrl, requestId)}/reject`;
  return await sendPortalApiRequest<TransferRequestActionResponse>(endpoint, 'POST', payload, token);
}

/**
 * POST /transfer-requests/{id}/process — council processes an approved request.
 * The optional response note explains that squadron membership mutation is
 * async/queued.
 */
export async function processTransferRequest(
  baseUrl: string,
  requestId: number,
  token?: string
): Promise<TransferRequestActionResponse> {
  const endpoint = `${transferRequestUrl(baseUrl, requestId)}/process`;
  return await sendPortalApiRequest<TransferRequestActionResponse>(endpoint, 'POST', undefined, token);
}