import { normalizeCompanionBaseUrl } from './flightPlanService';
import { sendPortalApiRequest } from './tauriBridge';

export interface SupplyOrderDepotOption {
  key: string;
  name: string;
  icao?: string | null;
  lat: number;
  lng: number;
}

export interface SupplyOrderAirbaseOption {
  id: number;
  name: string;
  icao?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface SupplyOrderWarehouseItemOption {
  id: number;
  name: string;
  dcsEntity?: string | null;
  category: string;
  weightLbs: number;
}

export interface SupplyOrderAirframeOption {
  value: string;
  label: string;
  shortName: string;
  maxPayloadLbs: number;
}

export interface ManagedSupplyOrderItem {
  id: number;
  warehouseItemId: number;
  name: string;
  dcsEntity?: string | null;
  category: string;
  quantity: number;
  unitWeightLbs: number;
  totalWeightLbs: number;
  requestedById?: number | null;
  requestedByName?: string | null;
  notes?: string | null;
  canRemove: boolean;
}

export interface ManagedSupplyOrder {
  id: number;
  identifier: string;
  campaignId: number;
  airframeType: string;
  airframeLabel: string;
  airframeShortName: string;
  maxPayloadLbs: number;
  originDepotKey?: string | null;
  originName: string;
  originIcao?: string | null;
  destinationAirbaseId: number;
  destinationAirbaseName: string;
  status: string;
  statusLabel: string;
  statusColor: string;
  isOpen: boolean;
  distanceNm: number;
  costLogisticsPoints: number;
  totalWeightLbs: number;
  totalItemsCount: number;
  payloadPercentage: number;
  flightCallsign?: string | null;
  createdByName?: string | null;
  dispatchedByName?: string | null;
  submittedAt?: string | null;
  dispatchedAt?: string | null;
  estimatedArrivalAt?: string | null;
  deliveredAt?: string | null;
  warehouseCreditedAt?: string | null;
  createdAt?: string | null;
  notes?: string | null;
  items: ManagedSupplyOrderItem[];
  canAddItems: boolean;
  canSubmit: boolean;
  canDispatch: boolean;
  canDeliver: boolean;
  canCancel: boolean;
}

export interface SupplyOrdersListResponse {
  success: boolean;
  orders: ManagedSupplyOrder[];
  depots: SupplyOrderDepotOption[];
  airbases: SupplyOrderAirbaseOption[];
  warehouse_items: SupplyOrderWarehouseItemOption[];
  airframes: SupplyOrderAirframeOption[];
  logistics_points_balance: number;
  permissions: {
    can_create: boolean;
    can_add_items: boolean;
    can_process: boolean;
  };
}

export async function fetchCampaignSupplyOrders(
  baseUrl: string,
  campaignId: number | string,
  token?: string
): Promise<SupplyOrdersListResponse> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest<SupplyOrdersListResponse>(
    `${cleanBase}/campaigns/${encodeURIComponent(String(campaignId))}/supply-orders`,
    'GET',
    undefined,
    token
  );
}

export async function createCampaignSupplyOrder(
  baseUrl: string,
  campaignId: number | string,
  payload: {
    airframe_type: string;
    origin_depot_key?: string | null;
    origin_name?: string | null;
    origin_icao?: string | null;
    origin_lat?: number | null;
    origin_lng?: number | null;
    destination_airbase_id: number;
    notes?: string | null;
  },
  token?: string
): Promise<{ success: boolean; order: ManagedSupplyOrder }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/campaigns/${encodeURIComponent(String(campaignId))}/supply-orders`,
    'POST',
    payload,
    token
  );
}

export async function addCampaignSupplyOrderItem(
  baseUrl: string,
  campaignId: number | string,
  orderId: number,
  payload: {
    warehouse_item_id: number;
    quantity: number;
    notes?: string | null;
  },
  token?: string
): Promise<{ success: boolean; order: ManagedSupplyOrder }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/campaigns/${encodeURIComponent(String(campaignId))}/supply-orders/${orderId}/items`,
    'POST',
    payload,
    token
  );
}

export async function removeCampaignSupplyOrderItem(
  baseUrl: string,
  campaignId: number | string,
  orderId: number,
  itemId: number,
  token?: string
): Promise<{ success: boolean; order: ManagedSupplyOrder }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/campaigns/${encodeURIComponent(String(campaignId))}/supply-orders/${orderId}/items/${itemId}`,
    'DELETE',
    undefined,
    token
  );
}

export async function transitionCampaignSupplyOrder(
  baseUrl: string,
  campaignId: number | string,
  orderId: number,
  action: 'submit' | 'dispatch' | 'deliver' | 'cancel',
  token?: string,
  payload?: { transit_minutes?: number | null }
): Promise<{ success: boolean; order: ManagedSupplyOrder }> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  return await sendPortalApiRequest(
    `${cleanBase}/campaigns/${encodeURIComponent(String(campaignId))}/supply-orders/${orderId}/${action}`,
    'POST',
    payload,
    token
  );
}
