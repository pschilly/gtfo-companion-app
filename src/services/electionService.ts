import {
  CallElectionPayload,
  ElectionCouncilComposition,
  ElectionDetail,
  ElectionsApiResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface ElectionActionResponse {
  success: boolean;
  error?: string;
  election?: ElectionDetail;
  council?: ElectionCouncilComposition;
  tag_apply_result?: {
    winners: string[];
    removed: string[];
  } | null;
}

export async function fetchElections(
  baseUrl: string,
  discordId?: string,
  electionId?: number | null,
  token?: string
): Promise<ElectionsApiResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const params = new URLSearchParams();
  if (discordId) params.set('discord_id', discordId);
  if (electionId && electionId > 0) params.set('election_id', String(electionId));
  const qs = params.toString();
  const endpoint = `${cleanBase}/elections${qs ? `?${qs}` : ''}`;

  return await sendPortalApiRequest<ElectionsApiResponse>(endpoint, 'GET', undefined, token);
}

export async function callNewElection(
  baseUrl: string,
  payload: CallElectionPayload,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections`;

  return await sendPortalApiRequest<ElectionActionResponse>(endpoint, 'POST', payload, token);
}

export async function updateElection(
  baseUrl: string,
  electionId: number,
  payload: Partial<CallElectionPayload>,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}`;

  return await sendPortalApiRequest<ElectionActionResponse>(endpoint, 'PATCH', payload, token);
}

export async function transitionElectionPhase(
  baseUrl: string,
  electionId: number,
  action: 'open_nominations' | 'open_voting' | 'conclude' | 'cancel' | 'sync_discord' | 'apply_director_tags',
  discordId?: string,
  token?: string,
  winnerUserIds?: number[]
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/phase`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    {
      action,
      discord_id: discordId,
      ...(winnerUserIds ? { winner_user_ids: winnerUserIds } : {}),
    },
    token
  );
}

export async function submitSelfNomination(
  baseUrl: string,
  electionId: number,
  statement: string,
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/nominate`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    {
      statement,
      discord_id: discordId,
    },
    token
  );
}

export async function submitCandidateVouch(
  baseUrl: string,
  electionId: number,
  nominationId: number,
  statement: string | null,
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/nominations/${nominationId}/vouch`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    {
      statement,
      discord_id: discordId,
    },
    token
  );
}

export async function qualifyNominationAction(
  baseUrl: string,
  electionId: number,
  nominationId: number,
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/nominations/${nominationId}/qualify`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    { discord_id: discordId },
    token
  );
}

export async function stepDownNominationAction(
  baseUrl: string,
  electionId: number,
  nominationId: number,
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/nominations/${nominationId}/step-down`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    { discord_id: discordId },
    token
  );
}

export async function disqualifyNominationAction(
  baseUrl: string,
  electionId: number,
  nominationId: number,
  reason: string | null,
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/nominations/${nominationId}/disqualify`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    {
      reason,
      discord_id: discordId,
    },
    token
  );
}

export async function castElectionBallot(
  baseUrl: string,
  electionId: number,
  nominationIds: number[],
  discordId?: string,
  token?: string
): Promise<ElectionActionResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/elections/${electionId}/vote`;

  return await sendPortalApiRequest<ElectionActionResponse>(
    endpoint,
    'POST',
    {
      nomination_ids: nominationIds,
      discord_id: discordId,
    },
    token
  );
}
