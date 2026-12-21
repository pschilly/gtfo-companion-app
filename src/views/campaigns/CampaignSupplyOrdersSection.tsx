import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowRight,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Package,
  PaperPlaneTilt,
  Plus,
  Trash,
  Truck,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { SearchableSelect } from '../../components/SearchableSelect';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  addCampaignSupplyOrderItem,
  createCampaignSupplyOrder,
  fetchCampaignSupplyOrders,
  ManagedSupplyOrder,
  removeCampaignSupplyOrderItem,
  SupplyOrderAirbaseOption,
  SupplyOrderAirframeOption,
  SupplyOrderDepotOption,
  SupplyOrderWarehouseItemOption,
  transitionCampaignSupplyOrder,
} from '../../services/campaignSupplyOrderService';

interface CampaignSupplyOrdersSectionProps {
  campaignId: number;
  getStatusBadgeClasses: (color: string) => string;
}

export const CampaignSupplyOrdersSection: React.FC<CampaignSupplyOrdersSectionProps> = ({
  campaignId,
  getStatusBadgeClasses,
}) => {
  const { settings, userSession, refreshCampaigns, devPermissionOverrides } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  const [orders, setOrders] = useState<ManagedSupplyOrder[]>([]);
  const [depots, setDepots] = useState<SupplyOrderDepotOption[]>([]);
  const [airbases, setAirbases] = useState<SupplyOrderAirbaseOption[]>([]);
  const [warehouseItems, setWarehouseItems] = useState<SupplyOrderWarehouseItemOption[]>([]);
  const [airframes, setAirframes] = useState<SupplyOrderAirframeOption[]>([]);
  const [lpBalance, setLpBalance] = useState(0);
  const [perms, setPerms] = useState({
    can_create: false,
    can_add_items: false,
    can_process: false,
  });

  const effectivePerms = React.useMemo(() => {
    if (!import.meta.env.DEV || !devPermissionOverrides.enabled || devPermissionOverrides.presetId === 'default') {
      return perms;
    }
    if (devPermissionOverrides.forceRecordsReadOnly) {
      return { can_create: false, can_add_items: false, can_process: false };
    }
    const preset = devPermissionOverrides.presetId;
    const isCouncilOrAdmin =
      preset === 'council_member' ||
      preset === 'super_admin' ||
      devPermissionOverrides.mapPermissions?.isCouncil === true ||
      devPermissionOverrides.mapPermissions?.isSuperAdmin === true;
    const isLeadership = isCouncilOrAdmin || preset === 'squadron_leadership';
    return {
      can_create: isCouncilOrAdmin,
      can_add_items: isLeadership,
      can_process: isCouncilOrAdmin,
    };
  }, [perms, devPermissionOverrides]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  // Add item inline state per order
  const [addingForOrderId, setAddingForOrderId] = useState<number | null>(null);
  const [itemWarehouseId, setItemWarehouseId] = useState('');
  const [itemQty, setItemQty] = useState('4');
  const [itemNotes, setItemNotes] = useState('');

  // Create order modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newAirframe, setNewAirframe] = useState('c17');
  const [newDepotKey, setNewDepotKey] = useState('');
  const [newDestAirbaseId, setNewDestAirbaseId] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [transitMinutesByOrder, setTransitMinutesByOrder] = useState<Record<number, string>>({});

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchCampaignSupplyOrders(baseUrl, campaignId, token);
      setOrders(res.orders || []);
      setDepots(res.depots || []);
      setAirbases(res.airbases || []);
      setWarehouseItems(res.warehouse_items || []);
      setAirframes(res.airframes || []);
      setLpBalance(res.logistics_points_balance ?? 0);
      setPerms(
        res.permissions || {
          can_create: false,
          can_add_items: false,
          can_process: false,
        }
      );
      if (res.depots?.length && !newDepotKey) {
        setNewDepotKey(res.depots[0].key);
      }
      if (res.airbases?.length && !newDestAirbaseId) {
        setNewDestAirbaseId(String(res.airbases[0].id));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load supply shipments.');
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, campaignId, token]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDestAirbaseId) return;
    setIsCreating(true);
    setErrorMsg(null);
    try {
      await createCampaignSupplyOrder(
        baseUrl,
        campaignId,
        {
          airframe_type: newAirframe,
          origin_depot_key: newDepotKey || null,
          destination_airbase_id: Number(newDestAirbaseId),
          notes: newNotes.trim() || null,
        },
        token
      );
      setCreateOpen(false);
      setNewNotes('');
      await Promise.all([loadOrders(), refreshCampaigns()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create supply shipment.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleAddItem = async (orderId: number) => {
    if (!itemWarehouseId) return;
    setBusyOrderId(orderId);
    setErrorMsg(null);
    try {
      await addCampaignSupplyOrderItem(
        baseUrl,
        campaignId,
        orderId,
        {
          warehouse_item_id: Number(itemWarehouseId),
          quantity: Math.max(1, Number(itemQty) || 1),
          notes: itemNotes.trim() || null,
        },
        token
      );
      setAddingForOrderId(null);
      setItemWarehouseId('');
      setItemQty('4');
      setItemNotes('');
      await Promise.all([loadOrders(), refreshCampaigns()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add item to supply shipment.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleRemoveItem = async (orderId: number, itemId: number) => {
    setBusyOrderId(orderId);
    setErrorMsg(null);
    try {
      await removeCampaignSupplyOrderItem(baseUrl, campaignId, orderId, itemId, token);
      await Promise.all([loadOrders(), refreshCampaigns()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove item.');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleTransition = async (
    orderId: number,
    action: 'submit' | 'dispatch' | 'deliver' | 'cancel'
  ) => {
    setBusyOrderId(orderId);
    setErrorMsg(null);
    try {
      const rawMinutes = transitMinutesByOrder[orderId];
      const parsedMinutes = rawMinutes ? Number(rawMinutes) : undefined;
      await transitionCampaignSupplyOrder(
        baseUrl,
        campaignId,
        orderId,
        action,
        token,
        action === 'dispatch' && parsedMinutes && parsedMinutes > 0
          ? { transit_minutes: Math.floor(parsedMinutes) }
          : undefined
      );
      await Promise.all([loadOrders(), refreshCampaigns()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Unable to ${action} supply shipment.`);
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
      <div className="flex items-center justify-between border-b border-stone-800/80 pb-3 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Package weight="duotone" className="w-5 h-5 text-amber-400" />
          <h3 className="text-sm font-bold text-stone-100 uppercase tracking-wider">
            Supply Shipments
          </h3>
          {orders.length > 0 && (
            <span className="px-2 py-0.5 text-[11px] font-bold tabular-nums rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {orders.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] font-mono text-stone-400 bg-stone-950 border border-stone-800 px-2 py-1 rounded-lg">
            {lpBalance.toLocaleString()} LP
          </span>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => void loadOrders()}
            title="Refresh supply shipments"
            className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          {effectivePerms.can_create && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="h-8 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>New Shipment</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="space-y-3.5">
        {isLoading && orders.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-400 flex flex-col items-center gap-2">
            <CircleNotch className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Loading supply shipments...</span>
          </div>
        ) : orders.length > 0 ? (
          orders.map((order) => {
            const payloadPct = Math.min(100, Math.max(0, order.payloadPercentage));
            const remainingLbs = Math.max(0, order.maxPayloadLbs - order.totalWeightLbs);
            const barColor =
              payloadPct >= 100
                ? 'bg-rose-500'
                : payloadPct >= 80
                  ? 'bg-amber-500'
                  : 'bg-sky-500';
            const dotColor =
              order.statusColor === 'warning'
                ? 'bg-amber-400 animate-pulse'
                : order.statusColor === 'info'
                  ? 'bg-sky-400'
                  : order.statusColor === 'primary'
                    ? 'bg-indigo-400 animate-pulse'
                    : 'bg-emerald-400';
            const isBusy = busyOrderId === order.id;

            return (
              <div
                key={order.id}
                className="p-4 rounded-2xl border border-stone-800/90 bg-stone-950/70 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-xs text-sky-400 tracking-wider">
                      #{order.identifier}
                    </span>
                    <span className="text-xs text-stone-400 truncate">
                      {order.flightCallsign} &bull; {order.airframeShortName}
                    </span>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider border flex items-center gap-1 shrink-0 ${getStatusBadgeClasses(
                      order.statusColor
                    )}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                    {order.statusLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                  <div className="flex items-center gap-1.5 text-stone-300 min-w-0">
                    <AirplaneTakeoff weight="duotone" className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span className="text-stone-400 truncate max-w-[130px]" title={order.originName}>
                      {order.originIcao || order.originName}
                    </span>
                    <ArrowRight className="w-2.5 h-2.5 text-stone-600 shrink-0" />
                    <span className="text-stone-100 font-semibold truncate">
                      {order.destinationAirbaseName}
                    </span>
                    {order.distanceNm > 0 && (
                      <span className="text-[11px] font-mono text-stone-500 shrink-0">
                        ({Math.round(order.distanceNm).toLocaleString()} NM)
                      </span>
                    )}
                  </div>

                  <div className="font-mono text-xs font-bold text-amber-400 shrink-0 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                    {order.costLogisticsPoints} LP
                  </div>
                </div>

                <div className="space-y-1.5 bg-stone-900/80 p-2.5 rounded-xl border border-stone-800/80">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-stone-400">
                      Payload:{' '}
                      <strong className="font-mono text-stone-200">
                        {Math.round(order.totalWeightLbs).toLocaleString()}
                      </strong>{' '}
                      <span className="font-mono">/ {order.maxPayloadLbs.toLocaleString()} lbs</span>
                    </span>
                    <span
                      className={`font-mono font-bold ${
                        payloadPct >= 100
                          ? 'text-rose-400'
                          : payloadPct >= 80
                            ? 'text-amber-400'
                            : 'text-sky-400'
                      }`}
                    >
                      {order.payloadPercentage}%
                    </span>
                  </div>
                  <div className="w-full bg-stone-950 rounded-full h-1.5 overflow-hidden border border-stone-800">
                    <div
                      className={`${barColor} h-1.5 rounded-full transition-all duration-300`}
                      style={{ width: `${payloadPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-stone-500 tabular-nums">
                    <span>{order.totalItemsCount} munitions units</span>
                    <span className="font-mono">{Math.round(remainingLbs).toLocaleString()} lbs free</span>
                  </div>
                </div>

                {/* Cargo Manifest */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider flex items-center justify-between">
                    <span>Cargo Manifest ({order.items.length})</span>
                    {effectivePerms.can_add_items && order.canAddItems && (
                      <button
                        type="button"
                        onClick={() =>
                          setAddingForOrderId((prev) => (prev === order.id ? null : order.id))
                        }
                        className="text-[11px] font-semibold normal-case text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" weight="bold" />
                        <span>{addingForOrderId === order.id ? 'Cancel' : 'Add Item'}</span>
                      </button>
                    )}
                  </div>

                  {addingForOrderId === order.id && (
                    <div className="p-2.5 rounded-xl bg-stone-900 border border-amber-500/35 space-y-2">
                      <SearchableSelect
                        value={itemWarehouseId}
                        onChange={setItemWarehouseId}
                        placeholder="Select munition / cargo item..."
                        searchPlaceholder="Search munitions by name or entity..."
                        options={warehouseItems.map((wi) => ({
                          value: String(wi.id),
                          label: `${wi.name} (${wi.weightLbs.toLocaleString()} lbs ea)`,
                          sublabel: wi.dcsEntity || undefined,
                        }))}
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={itemQty}
                          onChange={(e) => setItemQty(e.target.value)}
                          placeholder="Qty"
                          className="w-20 h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100 focus:outline-none"
                        />
                        <input
                          type="text"
                          value={itemNotes}
                          onChange={(e) => setItemNotes(e.target.value)}
                          placeholder="Notes (optional)"
                          className="flex-1 h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-200 focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !itemWarehouseId}
                          onClick={() => void handleAddItem(order.id)}
                          className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  )}

                  {order.items.length > 0 ? (
                    <div className="divide-y divide-stone-800/60 rounded-xl border border-stone-800/60 bg-stone-900/50 max-h-40 overflow-y-auto">
                      {order.items.map((item) => (
                        <div key={item.id} className="p-2 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-stone-200 truncate">{item.name}</span>
                              <span className="px-1.5 py-0.2 rounded text-[11px] font-mono font-bold bg-sky-500/15 text-sky-300 border border-sky-500/25">
                                &times;{item.quantity}
                              </span>
                            </div>
                            <div className="text-[11px] text-stone-400 flex items-center gap-2 flex-wrap">
                              <span className="font-mono">{item.totalWeightLbs.toLocaleString()} lbs</span>
                              {item.requestedByName && (
                                <span className="text-stone-500">by {item.requestedByName}</span>
                              )}
                              {item.notes && (
                                <span className="text-stone-500 italic truncate">
                                  &bull; &ldquo;{item.notes}&rdquo;
                                </span>
                              )}
                            </div>
                          </div>
                          {effectivePerms.can_add_items && item.canRemove && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemoveItem(order.id, item.id)}
                              className="p-1 rounded-lg text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                              title="Remove item"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 text-center text-xs text-stone-500 border border-dashed border-stone-800 rounded-xl bg-stone-950/40">
                      Hold empty.
                    </div>
                  )}
                </div>

                {(order.estimatedArrivalAt || order.warehouseCreditedAt) && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {order.status === 'in_transit' && order.estimatedArrivalAt && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/35 text-indigo-300 font-mono">
                        ETA:{' '}
                        {new Date(order.estimatedArrivalAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                    {order.warehouseCreditedAt && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-semibold">
                        Warehouse Credited
                      </span>
                    )}
                  </div>
                )}

                {/* Lifecycle Actions (Council / Game Masters) */}
                {effectivePerms.can_process &&
                  (order.canSubmit || order.canDispatch || order.canDeliver || order.canCancel) && (
                  <div className="pt-2 border-t border-stone-800/80 flex flex-wrap items-center justify-end gap-1.5">
                    {order.canDispatch && (
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={transitMinutesByOrder[order.id] ?? ''}
                        onChange={(e) =>
                          setTransitMinutesByOrder((prev) => ({
                            ...prev,
                            [order.id]: e.target.value,
                          }))
                        }
                        placeholder="ETA min (auto)"
                        title="Optional transit time in minutes (blank = calculated from distance at 450 kts)"
                        className="w-28 h-7 px-2 rounded-lg bg-stone-900 border border-stone-700 text-[11px] font-mono text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-indigo-400/60"
                      />
                    )}
                    {order.canSubmit && (
                      <button
                        type="button"
                        disabled={isBusy || order.items.length === 0}
                        onClick={() => void handleTransition(order.id, 'submit')}
                        className="h-7 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <PaperPlaneTilt className="w-3 h-3" />
                        <span>Submit</span>
                      </button>
                    )}
                    {order.canDispatch && (
                      <button
                        type="button"
                        disabled={isBusy || order.items.length === 0}
                        onClick={() => void handleTransition(order.id, 'dispatch')}
                        className="h-7 px-2.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/40 text-indigo-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <Truck className="w-3 h-3" />
                        <span>Dispatch ({order.costLogisticsPoints} LP)</span>
                      </button>
                    )}
                    {order.canDeliver && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTransition(order.id, 'deliver')}
                        className="h-7 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <CheckCircle className="w-3 h-3" />
                        <span>Mark Delivered</span>
                      </button>
                    )}
                    {order.canCancel && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleTransition(order.id, 'cancel')}
                        className="h-7 px-2.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <XCircle className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-800 rounded-2xl space-y-2 bg-stone-950/40">
            <Package className="w-8 h-8 text-stone-600 mx-auto opacity-60" />
            <p className="text-stone-300 font-medium">
              No supply shipments currently scheduled.
            </p>
          </div>
        )}
      </div>

      <FloatingModalWindow
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateOrder}
        title="New Supply Shipment Request"
        subtitle="Create an open manifest for Squadron Leadership & Council to populate"
        icon={<Package className="w-5 h-5 text-amber-400" weight="duotone" />}
        defaultWidth={520}
        defaultHeight={460}
        minWidth={380}
        minHeight={340}
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">Transport Airframe</label>
            <select
              value={newAirframe}
              onChange={(e) => setNewAirframe(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
            >
              {airframes.map((af) => (
                <option key={af.value} value={af.value}>
                  {af.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">Origin Supply Depot</label>
            <SearchableSelect
              value={newDepotKey}
              onChange={setNewDepotKey}
              placeholder="Select origin depot..."
              searchPlaceholder="Search depot name or ICAO..."
              buttonClassName="h-9 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
              options={depots.map((d) => ({
                value: d.key,
                label: `${d.icao ? `${d.icao} — ` : ''}${d.name}`,
                sublabel: d.key,
              }))}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">Destination Airbase</label>
            <SearchableSelect
              value={newDestAirbaseId}
              onChange={setNewDestAirbaseId}
              placeholder="Select destination airbase..."
              searchPlaceholder="Search airbase name or ICAO..."
              buttonClassName="h-9 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
              options={airbases.map((ab) => ({
                value: String(ab.id),
                label: `${ab.name}${ab.icao ? ` (${ab.icao})` : ''}`,
                sublabel: ab.icao || undefined,
              }))}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">Notes (optional)</label>
            <textarea
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              rows={3}
              placeholder="Priority instructions, airframe focus, etc."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div className="pt-2 border-t border-stone-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreating || !newDestAirbaseId}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isCreating && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Request</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
