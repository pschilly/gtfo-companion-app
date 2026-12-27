import { TaskforceFrequencyItem } from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { isTauriRuntime, sendPortalApiRequest } from './tauriBridge';

export interface TaskforceFrequenciesResponse {
  success: boolean;
  frequencies: TaskforceFrequencyItem[];
}

export async function fetchTaskforceFrequencies(
  portalBaseUrl: string,
  token?: string
): Promise<TaskforceFrequencyItem[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  const cleanBase = normalizeCompanionBaseUrl(portalBaseUrl);
  const resp = await sendPortalApiRequest<TaskforceFrequenciesResponse>(
    `${cleanBase}/frequencies`,
    'GET',
    undefined,
    token
  );
  return Array.isArray(resp?.frequencies) ? resp.frequencies : [];
}
