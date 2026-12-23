import {
  AirbaseChartItem,
  AirbaseChartWritePayload,
  AirbaseOpsBootstrapResponse,
  AirbaseOpsTheatrePayload,
  AirbaseProcedurePayload,
  CampaignMapProcedure,
  FlightPlanAirfieldChartsResponse,
} from '../types';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface AirbaseProcedureAuthOptions {
  discordId?: string | null;
  token?: string | null;
}

/**
 * GET /api/v1/companion/airbase-operations/bootstrap
 */
export async function fetchAirbaseOperationsBootstrap(
  baseUrl: string,
  options: AirbaseProcedureAuthOptions = {}
): Promise<AirbaseOpsBootstrapResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/bootstrap`;
  const res = await sendPortalApiRequest<AirbaseOpsBootstrapResponse>(
    endpoint,
    'GET',
    undefined,
    options.token || undefined
  );

  if (!res || !Array.isArray(res.theatres)) {
    throw new Error('Failed to load Airbase Operations theatres.');
  }

  return res;
}

/**
 * GET /api/v1/companion/airbase-operations/theatres/{theatreId}
 */
export async function fetchAirbaseOperationsTheatre(
  baseUrl: string,
  theatreId: number,
  options: AirbaseProcedureAuthOptions = {}
): Promise<AirbaseOpsTheatrePayload> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/theatres/${encodeURIComponent(String(theatreId))}`;
  const res = await sendPortalApiRequest<AirbaseOpsTheatrePayload>(
    endpoint,
    'GET',
    undefined,
    options.token || undefined
  );

  if (!res || !res.theatre) {
    throw new Error('Failed to load theatre airbases and procedures.');
  }

  return res;
}

/**
 * POST /api/v1/companion/airbase-operations/procedures
 */
export async function createAirbaseProcedure(
  baseUrl: string,
  payload: AirbaseProcedurePayload,
  options: AirbaseProcedureAuthOptions = {}
): Promise<CampaignMapProcedure> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/procedures`;
  const res = await sendPortalApiRequest<{ success?: boolean; procedure?: CampaignMapProcedure }>(
    endpoint,
    'POST',
    payload,
    options.token || undefined
  );

  if (!res?.procedure) {
    throw new Error('Server did not return the created procedure.');
  }

  return res.procedure;
}

/**
 * PUT /api/v1/companion/airbase-operations/procedures/{procedureId}
 */
export async function updateAirbaseProcedure(
  baseUrl: string,
  procedureId: number,
  payload: Partial<AirbaseProcedurePayload>,
  options: AirbaseProcedureAuthOptions = {}
): Promise<CampaignMapProcedure> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/procedures/${encodeURIComponent(String(procedureId))}`;
  const res = await sendPortalApiRequest<{ success?: boolean; procedure?: CampaignMapProcedure }>(
    endpoint,
    'PUT',
    payload,
    options.token || undefined
  );

  if (!res?.procedure) {
    throw new Error('Server did not return the updated procedure.');
  }

  return res.procedure;
}

/**
 * POST /api/v1/companion/airbase-operations/procedures/{procedureId}/duplicate
 */
export async function duplicateAirbaseProcedure(
  baseUrl: string,
  procedureId: number,
  options: AirbaseProcedureAuthOptions = {}
): Promise<CampaignMapProcedure> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/procedures/${encodeURIComponent(
    String(procedureId)
  )}/duplicate`;
  const res = await sendPortalApiRequest<{ success?: boolean; procedure?: CampaignMapProcedure }>(
    endpoint,
    'POST',
    {},
    options.token || undefined
  );

  if (!res?.procedure) {
    throw new Error('Server did not return the duplicated procedure.');
  }

  return res.procedure;
}

/**
 * DELETE /api/v1/companion/airbase-operations/procedures/{procedureId}
 */
export async function deleteAirbaseProcedure(
  baseUrl: string,
  procedureId: number,
  options: AirbaseProcedureAuthOptions = {}
): Promise<{ deleted_id: number; airbase_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/procedures/${encodeURIComponent(
    String(procedureId)
  )}`;
  const res = await sendPortalApiRequest<{
    success?: boolean;
    deleted_id: number;
    airbase_id: number;
  }>(endpoint, 'DELETE', undefined, options.token || undefined);

  return {
    deleted_id: res?.deleted_id ?? procedureId,
    airbase_id: res?.airbase_id ?? 0,
  };
}

/**
 * POST /api/v1/companion/airbase-operations/charts
 */
export async function createAirbaseChart(
  baseUrl: string,
  payload: AirbaseChartWritePayload & { image_base64: string },
  options: AirbaseProcedureAuthOptions = {}
): Promise<AirbaseChartItem> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/charts`;
  const res = await sendPortalApiRequest<{ success?: boolean; chart?: AirbaseChartItem }>(
    endpoint,
    'POST',
    payload,
    options.token || undefined
  );

  if (!res?.chart) {
    throw new Error('Server did not return the uploaded chart.');
  }

  return res.chart;
}

/**
 * PUT /api/v1/companion/airbase-operations/charts/{chartId}
 */
export async function updateAirbaseChart(
  baseUrl: string,
  chartId: number,
  payload: Partial<AirbaseChartWritePayload>,
  options: AirbaseProcedureAuthOptions = {}
): Promise<AirbaseChartItem> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/charts/${encodeURIComponent(String(chartId))}`;
  const res = await sendPortalApiRequest<{ success?: boolean; chart?: AirbaseChartItem }>(
    endpoint,
    'PUT',
    payload,
    options.token || undefined
  );

  if (!res?.chart) {
    throw new Error('Server did not return the updated chart.');
  }

  return res.chart;
}

/**
 * DELETE /api/v1/companion/airbase-operations/charts/{chartId}
 */
export async function deleteAirbaseChart(
  baseUrl: string,
  chartId: number,
  options: AirbaseProcedureAuthOptions = {}
): Promise<{ deleted_id: number; airbase_id: number }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbase-operations/charts/${encodeURIComponent(String(chartId))}`;
  const res = await sendPortalApiRequest<{
    success?: boolean;
    deleted_id: number;
    airbase_id: number;
  }>(endpoint, 'DELETE', undefined, options.token || undefined);

  return {
    deleted_id: res?.deleted_id ?? chartId,
    airbase_id: res?.airbase_id ?? 0,
  };
}

/**
 * GET /api/v1/companion/flight-plans/{idOrIdentifier}/charts
 */
export async function fetchFlightPlanAirfieldCharts(
  baseUrl: string,
  idOrIdentifier: string | number,
  token?: string | null
): Promise<FlightPlanAirfieldChartsResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/flight-plans/${encodeURIComponent(String(idOrIdentifier))}/charts`;
  const res = await sendPortalApiRequest<FlightPlanAirfieldChartsResponse>(
    endpoint,
    'GET',
    undefined,
    token || undefined
  );

  return {
    success: res?.success ?? true,
    departure_airbase: res?.departure_airbase ?? null,
    destination_airbase: res?.destination_airbase ?? null,
    charts: Array.isArray(res?.charts) ? res.charts : [],
  };
}

/**
 * GET /api/v1/companion/airbases/{airbaseId}/charts
 * Member-accessible read-only listing of active charts for a specific airbase.
 */
export async function fetchAirbaseActiveCharts(
  baseUrl: string,
  airbaseId: number,
  token?: string | null
): Promise<AirbaseChartItem[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const endpoint = `${cleanBase}/airbases/${encodeURIComponent(String(airbaseId))}/charts`;
  const res = await sendPortalApiRequest<{ success?: boolean; charts?: AirbaseChartItem[] }>(
    endpoint,
    'GET',
    undefined,
    token || undefined
  );

  return Array.isArray(res?.charts) ? res.charts : [];
}
