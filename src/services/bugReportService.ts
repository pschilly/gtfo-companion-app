import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface BugReportScreenshotInput {
  name: string;
  data_url: string;
}

export interface BugReportPayload {
  title: string;
  comments: string;
  steps_to_reproduce?: string;
  app_version?: string;
  active_view?: string;
  platform?: string;
  include_log: boolean;
  log_file_name?: string;
  log_content?: string;
  log_truncated?: boolean;
  discord_id?: string;
  reporter_name?: string;
  screenshots?: BugReportScreenshotInput[];
}

export interface BugReportIssue {
  number: number;
  title: string;
  url: string;
  html_url: string;
  screenshots_count?: number;
}

export interface BugReportResponse {
  success: boolean;
  error?: string;
  issue?: BugReportIssue;
}

export async function submitBugReport(
  baseUrl: string,
  payload: BugReportPayload,
  token?: string
): Promise<BugReportResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/bug-reports`;

  return await sendPortalApiRequest<BugReportResponse>(endpoint, 'POST', payload, token);
}
