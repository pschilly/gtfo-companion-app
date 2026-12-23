import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  Crown,
  PaperPlaneRight,
  ShieldCheck,
  Swap,
  UsersFour,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { normalizePortalCdnUrl } from '../data/portalData';
import {
  approveDepartingTransferRequest,
  approveIncomingTransferRequest,
  cancelTransferRequest,
  createTransferRequest,
  fetchTransferOptions,
  fetchTransferRequests,
  processTransferRequest,
  rejectTransferRequest,
  TransferRequestCreatePayload,
} from '../services/transferRequestService';
import {
  TransferOptionsResponse,
  TransferRequestGroupValue,
  TransferRequestItem,
  TransferRequestStatus,
  TransferRequestType,
  TransferRequestsPermissions,
} from '../types';

const DEFAULT_TRANSFER_PERMISSIONS: TransferRequestsPermissions = {
  can_submit: false,
  can_approve_departing: false,
  can_approve_incoming: false,
  can_process: false,
  can_reject: false,
  can_view_queue: false,
  can_view_all: false,
};

const STATUS_BADGE_CLASS: Record<TransferRequestStatus, string> = {
  pending: 'bg-stone-800 text-stone-300 border-stone-600',
  approved_by_leadership: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  processed: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  cancelled: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
};

const STATUS_LABEL: Record<TransferRequestStatus, string> = {
  pending: 'Pending',
  approved_by_leadership: 'Approved',
  processed: 'Processed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

const TYPE_LABEL: Record<TransferRequestType, string> = {
  squadron_transfer: 'Squadron Transfer',
  group_transfer: 'Group Transfer',
};

function formatRequestDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function groupLabel(group?: TransferRequestGroupValue | null): string {
  if (!group) return '—';
  return group === 'core' ? 'CORE' : 'Community';
}

/** Plain-text summary of where a request is headed. Rendered safely by React (no HTML injection). */
function describeRequestTarget(req: TransferRequestItem): string {
  if (req.type === 'squadron_transfer') {
    const from = req.current_squadron?.name || '—';
    const to = req.target_squadron?.name || '—';
    return `${from} → ${to}`;
  }
  return `Group → ${groupLabel(req.target_group)}`;
}

const StatusBadge: React.FC<{ status: TransferRequestStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide border ${
      STATUS_BADGE_CLASS[status] || STATUS_BADGE_CLASS.cancelled
    }`}
  >
    {STATUS_LABEL[status] || status}
  </span>
);

const TypeBadge: React.FC<{ type: TransferRequestType }> = ({ type }) => (
  <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border border-stone-700 bg-stone-900 text-stone-400 shrink-0">
    {TYPE_LABEL[type] || type}
  </span>
);

const ApprovalPill: React.FC<{
  state: 'pending' | 'approved';
  approverName?: string | null;
  cancelled?: boolean;
}> = ({ state, approverName, cancelled = false }) => {
  if (cancelled) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-stone-700/80 bg-stone-900 text-stone-500">
        <span>N/A</span>
      </span>
    );
  }

  if (state === 'approved') {
    return (
      <div className="inline-flex flex-col items-start gap-0.5">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
          <CheckCircle className="w-3 h-3 shrink-0" weight="fill" />
          <span>Approved</span>
        </span>
        {approverName && (
          <span className="text-[10px] text-stone-500 pl-1">by {approverName}</span>
        )}
      </div>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border border-amber-500/30 bg-amber-500/10 text-amber-300/90">
      <Clock className="w-3 h-3 shrink-0" weight="bold" />
      <span>Pending</span>
    </span>
  );
};

const SquadronApprovalTracker: React.FC<{ req: TransferRequestItem }> = ({ req }) => {
  const isCancelled = req.status === 'cancelled';
  const steps = [
    {
      key: 'departing',
      label: 'Departing',
      squadron: req.current_squadron?.name ?? 'Current Squadron',
      state: req.departing_approval,
      approver: req.departing_approver?.name,
    },
    {
      key: 'incoming',
      label: 'Incoming',
      squadron: req.target_squadron?.name ?? 'Target Squadron',
      state: req.incoming_approval,
      approver: req.incoming_approver?.name,
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
      {steps.map((step) => {
        const isApproved = !isCancelled && step.state === 'approved';
        return (
          <div
            key={step.key}
            className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 transition-colors ${
              isApproved
                ? 'border-emerald-500/30 bg-emerald-500/[0.06]'
                : 'border-stone-800 bg-stone-900/70'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-stone-500">
                {step.label}
              </div>
              <div className="text-xs font-medium text-stone-300 truncate">{step.squadron}</div>
              {isApproved && step.approver && (
                <div className="text-[10px] text-emerald-400/80 truncate mt-0.5">
                  Approved by {step.approver}
                </div>
              )}
            </div>
            <div className="shrink-0">
              {isCancelled ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border border-stone-700 bg-stone-900 text-stone-500">
                  N/A
                </span>
              ) : isApproved ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                  <CheckCircle className="w-3 h-3" weight="fill" />
                  <span>Approved</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border border-amber-500/30 bg-amber-500/10 text-amber-300/90">
                  <Clock className="w-3 h-3" weight="bold" />
                  <span>Pending</span>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface RejectModalState {
  request: TransferRequestItem;
}

export const TransferRequestsView: React.FC = () => {
  const {
    userSession,
    permissions,
    settings,
    squadronsList,
    addLog,
    addNotification,
    requestedTransferTab,
    setRequestedTransferTab,
  } = useApp();

  const transferPerms = permissions.crud.transfer_requests ?? DEFAULT_TRANSFER_PERMISSIONS;
  const canSeeLeadershipQueue = Boolean(
    transferPerms.can_view_queue || transferPerms.can_approve_departing || transferPerms.can_approve_incoming
  );
  const canSeeCouncilQueue = Boolean(transferPerms.can_process || transferPerms.can_view_all);
  const canViewAllCouncil = Boolean(transferPerms.can_view_all);

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  // View tab (mine | leadership | council)
  const [activeViewTab, setActiveViewTab] = useState<'mine' | 'leadership' | 'council'>('mine');

  // Member data: transfer options + own request list
  const [options, setOptions] = useState<TransferOptionsResponse | null>(null);
  const [mine, setMine] = useState<TransferRequestItem[]>([]);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [isLoadingMember, setIsLoadingMember] = useState(false);

  // Leadership queue (scope=queue)
  const [queue, setQueue] = useState<TransferRequestItem[]>([]);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [isLoadingQueue, setIsLoadingQueue] = useState(false);

  // Council queue (scope=process, or scope=all when permitted)
  const [councilScope, setCouncilScope] = useState<'process' | 'all'>('process');
  const [council, setCouncil] = useState<TransferRequestItem[]>([]);
  const [councilError, setCouncilError] = useState<string | null>(null);
  const [isLoadingCouncil, setIsLoadingCouncil] = useState(false);
  const [processNote, setProcessNote] = useState<string | null>(null);

  // Member submit form
  const [formType, setFormType] = useState<TransferRequestType>('squadron_transfer');
  const [targetSquadronId, setTargetSquadronId] = useState<string>('');
  const [targetGroup, setTargetGroup] = useState<string>('');
  const [userNote, setUserNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Row actions + council reject modal
  const [actioningId, setActioningId] = useState<number | null>(null);
  const [rejectModal, setRejectModal] = useState<RejectModalState | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [isRejecting, setIsRejecting] = useState(false);

  // Toast (matches the floating toast idiom used across views)
  const [toast, setToast] = useState<{ level: 'success' | 'error' | 'info'; title: string; message: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback(
    (level: 'success' | 'error' | 'info', title: string, message: string) => {
      setToast({ level, title, message });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
    },
    []
  );
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const errorMessage = useCallback((err: unknown, fallback: string): string => {
    if (err instanceof Error && err.message) return err.message;
    const text = typeof err === 'string' ? err : '';
    return text.trim() ? text : fallback;
  }, []);

  // ---------- Loading ----------
  const loadMemberData = useCallback(async () => {
    if (!userSession?.hasPortalToken) return;
    setIsLoadingMember(true);
    setMemberError(null);
    try {
      const [optionsRes, mineRes] = await Promise.all([
        fetchTransferOptions(baseUrl, token),
        fetchTransferRequests(baseUrl, 'mine', token),
      ]);
      setOptions(optionsRes ?? null);
      setMine(Array.isArray(mineRes?.requests) ? mineRes.requests : []);
    } catch (err) {
      const msg = errorMessage(err, 'Failed to load transfer requests.');
      setMemberError(msg);
      addLog('error', 'PORTAL', `Failed to load transfer requests: ${msg}`);
    } finally {
      setIsLoadingMember(false);
    }
  }, [baseUrl, token, userSession?.hasPortalToken, addLog, errorMessage]);

  const loadQueue = useCallback(async () => {
    if (!canSeeLeadershipQueue || !userSession?.hasPortalToken) return;
    setIsLoadingQueue(true);
    try {
      const res = await fetchTransferRequests(baseUrl, 'queue', token);
      setQueue(Array.isArray(res?.requests) ? res.requests : []);
      setQueueError(null);
    } catch (err) {
      const msg = errorMessage(err, 'Failed to load the leadership queue.');
      setQueueError(msg);
      addLog('error', 'PORTAL', `Failed to load transfer queue: ${msg}`);
    } finally {
      setIsLoadingQueue(false);
    }
  }, [canSeeLeadershipQueue, baseUrl, token, userSession?.hasPortalToken, addLog, errorMessage]);

  const loadCouncil = useCallback(async () => {
    if (!canSeeCouncilQueue || !userSession?.hasPortalToken) return;
    setIsLoadingCouncil(true);
    try {
      const res = await fetchTransferRequests(baseUrl, councilScope, token);
      setCouncil(Array.isArray(res?.requests) ? res.requests : []);
      setCouncilError(null);
    } catch (err) {
      const msg = errorMessage(err, 'Failed to load the council queue.');
      setCouncilError(msg);
      addLog('error', 'PORTAL', `Failed to load council transfer queue: ${msg}`);
    } finally {
      setIsLoadingCouncil(false);
    }
  }, [canSeeCouncilQueue, councilScope, baseUrl, token, userSession?.hasPortalToken, addLog, errorMessage]);

  useEffect(() => {
    void loadMemberData();
  }, [loadMemberData]);

  useEffect(() => {
    if (canSeeLeadershipQueue) void loadQueue();
  }, [canSeeLeadershipQueue, loadQueue]);

  useEffect(() => {
    if (canSeeCouncilQueue) void loadCouncil();
  }, [canSeeCouncilQueue, loadCouncil]);

  useEffect(() => {
    if (activeViewTab === 'leadership' && !canSeeLeadershipQueue) {
      setActiveViewTab('mine');
    } else if (activeViewTab === 'council' && !canSeeCouncilQueue) {
      setActiveViewTab('mine');
    }
  }, [activeViewTab, canSeeLeadershipQueue, canSeeCouncilQueue]);

  useEffect(() => {
    if (!requestedTransferTab) return;
    if (requestedTransferTab === 'council') {
      if (canSeeCouncilQueue) {
        setActiveViewTab('council');
        if (councilScope !== 'process') {
          setCouncilScope('process');
        } else {
          void loadCouncil();
        }
      }
      setRequestedTransferTab(null);
      return;
    }
    if (requestedTransferTab === 'leadership') {
      if (canSeeLeadershipQueue) {
        setActiveViewTab('leadership');
        void loadQueue();
      }
      setRequestedTransferTab(null);
      return;
    }
    setActiveViewTab('mine');
    setRequestedTransferTab(null);
  }, [
    requestedTransferTab,
    canSeeCouncilQueue,
    canSeeLeadershipQueue,
    councilScope,
    setRequestedTransferTab,
    loadCouncil,
    loadQueue,
  ]);

  const refreshAll = useCallback(async () => {
    await Promise.all([
      loadMemberData(),
      canSeeLeadershipQueue ? loadQueue() : Promise.resolve(),
      canSeeCouncilQueue ? loadCouncil() : Promise.resolve(),
    ]);
  }, [loadMemberData, loadQueue, loadCouncil, canSeeLeadershipQueue, canSeeCouncilQueue]);

  // ---------- Member actions ----------
  const targetSquadronOptions = options?.target_squadrons ?? [];
  const targetGroupOptions = options?.target_groups ?? [];
  const hasActiveRequestOfType =
    formType === 'squadron_transfer'
      ? Boolean(options?.active_requests?.squadron_transfer)
      : Boolean(options?.active_requests?.group_transfer);
  const targetMissing = formType === 'squadron_transfer' ? !targetSquadronId : !targetGroup;
  const submitDisabled =
    !userSession?.hasPortalToken || !transferPerms.can_submit || isSubmitting || hasActiveRequestOfType || targetMissing;

  const handleSubmitRequest = async () => {
    setFormError(null);
    if (submitDisabled) return;

    const payload: TransferRequestCreatePayload = { type: formType };
    if (formType === 'squadron_transfer') {
      payload.target_squadron_id = Number(targetSquadronId);
    } else {
      payload.target_group = targetGroup as TransferRequestGroupValue;
    }
    const trimmedNote = userNote.trim();
    if (trimmedNote) payload.user_note = trimmedNote;

    setIsSubmitting(true);
    try {
      await createTransferRequest(baseUrl, payload, token);
      setTargetSquadronId('');
      setTargetGroup('');
      setUserNote('');
      addLog('success', 'PORTAL', `Submitted ${TYPE_LABEL[formType].toLowerCase()} request.`);
      addNotification({
        title: 'Transfer Request Submitted',
        message: `Your ${TYPE_LABEL[formType].toLowerCase()} request is now pending review.`,
        category: 'app',
        actionTab: 'transfer_requests',
        metadata: { transferTab: 'mine' },
        fingerprint: `transfer:submitted:${formType}:${Date.now()}`,
      });
      showToast('success', 'Request Submitted', `Your ${TYPE_LABEL[formType].toLowerCase()} request is now pending review.`);
      await refreshAll();
    } catch (err) {
      const msg = errorMessage(err, 'Unable to submit the request.');
      setFormError(msg);
      addLog('error', 'PORTAL', `Failed to submit transfer request: ${msg}`);
      showToast('error', 'Submission Failed', msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelRequest = async (requestId: number) => {
    setActioningId(requestId);
    try {
      await cancelTransferRequest(baseUrl, requestId, token);
      addLog('info', 'PORTAL', `Cancelled transfer request #${requestId}.`);
      showToast('success', 'Request Cancelled', 'Your transfer request has been cancelled.');
      await refreshAll();
    } catch (err) {
      const msg = errorMessage(err, 'Unable to cancel the request.');
      addLog('error', 'PORTAL', `Failed to cancel transfer request #${requestId}: ${msg}`);
      showToast('error', 'Cancellation Failed', msg);
    } finally {
      setActioningId(null);
    }
  };

  // ---------- Leadership actions ----------
  const handleApprove = async (requestId: number, side: 'departing' | 'incoming') => {
    setActioningId(requestId);
    try {
      if (side === 'departing') {
        await approveDepartingTransferRequest(baseUrl, requestId, token);
      } else {
        await approveIncomingTransferRequest(baseUrl, requestId, token);
      }
      addLog('success', 'PORTAL', `Approved ${side} side of transfer request #${requestId}.`);
      showToast('success', 'Decision Recorded', `The ${side} approval for request #${requestId} has been recorded.`);
      await refreshAll();
    } catch (err) {
      const msg = errorMessage(err, 'Unable to record the approval.');
      addLog('error', 'PORTAL', `Failed to approve transfer request #${requestId}: ${msg}`);
      showToast('error', 'Approval Failed', msg);
    } finally {
      setActioningId(null);
    }
  };

  // ---------- Council actions ----------
  const openRejectModal = (request: TransferRequestItem) => {
    setRejectModal({ request });
    setRejectNote('');
    setRejectError(null);
  };

  const handleRejectSubmit = async () => {
    if (!rejectModal) return;
    const { request } = rejectModal;
    setIsRejecting(true);
    setRejectError(null);
    try {
      const note = rejectNote.trim();
      await rejectTransferRequest(baseUrl, request.id, note ? { note } : {}, token);
      addLog('success', 'PORTAL', `Rejected transfer request #${request.id}.`);
      addNotification({
        title: 'Transfer Request Rejected',
        message: `Transfer request #${request.id} was rejected.`,
        category: 'app',
        actionTab: 'transfer_requests',
        metadata: { transferTab: 'council', transferRequestId: request.id },
        fingerprint: `transfer:reject:${request.id}:${Date.now()}`,
      });
      showToast('success', 'Request Rejected', `Request #${request.id} was rejected.`);
      setRejectModal(null);
      await refreshAll();
    } catch (err) {
      const msg = errorMessage(err, 'Unable to record the rejection.');
      setRejectError(msg);
      addLog('error', 'PORTAL', `Failed to reject transfer request #${request.id}: ${msg}`);
    } finally {
      setIsRejecting(false);
    }
  };

  const handleProcess = async (requestId: number) => {
    setActioningId(requestId);
    try {
      const res = await processTransferRequest(baseUrl, requestId, token);
      addLog('success', 'PORTAL', `Processed transfer request #${requestId}.`);
      if (res?.note) {
        setProcessNote(res.note);
        showToast('info', 'Request Processed', res.note);
      } else {
        setProcessNote(null);
        showToast('success', 'Request Processed', `Request #${requestId} has been processed.`);
      }
      // Membership mutation is async/queued — refetch options and queues.
      await refreshAll();
    } catch (err) {
      const msg = errorMessage(err, 'Unable to process the request.');
      addLog('error', 'PORTAL', `Failed to process transfer request #${requestId}: ${msg}`);
      showToast('error', 'Processing Failed', msg);
    } finally {
      setActioningId(null);
    }
  };

  const myActiveCount = mine.filter(
    (req) => req.status === 'pending' || req.status === 'approved_by_leadership'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        ariaLabel="Transfer Requests breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          { label: 'Transfer Requests', icon: <Swap className="w-3.5 h-3.5" /> },
        ]}
        title="Transfer Requests"
        subtitle="Request a squadron or group transfer, and track your request through leadership approval and council processing."
        badges={
          <>
            {canSeeLeadershipQueue && queue.length > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wide">
                {queue.length} Pending Approval
              </span>
            )}
            {canSeeCouncilQueue && council.length > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] font-bold uppercase tracking-wide">
                {council.length} In Council Queue
              </span>
            )}
          </>
        }
        actions={
          <button
            type="button"
            onClick={() => void refreshAll()}
            disabled={isLoadingMember || isLoadingQueue || isLoadingCouncil}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            {isLoadingMember || isLoadingQueue || isLoadingCouncil ? (
              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowsClockwise className="w-3.5 h-3.5" />
            )}
            <span>Refresh</span>
          </button>
        }
      />

      {/* Summary stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="My Requests" value={mine.length} tone="sky" />
        <StatCard label="My Active" value={myActiveCount} tone="stone" />
        {canSeeLeadershipQueue && <StatCard label="Leadership Queue" value={queue.length} tone="amber" />}
        {canSeeCouncilQueue && <StatCard label="Council Queue" value={council.length} tone="emerald" />}
      </div>

      {!userSession?.hasPortalToken && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 flex items-start gap-3">
          <WarningCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" weight="fill" />
          <div className="min-w-0">
            <div className="text-xs font-display font-bold text-amber-200">Sign in required</div>
            <div className="text-xs text-amber-300/80 mt-0.5 leading-snug">
              Sign in with Discord to view or submit transfer requests.
            </div>
          </div>
        </div>
      )}

      {memberError && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 flex items-start gap-3">
          <WarningCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" weight="fill" />
          <div className="min-w-0">
            <div className="text-xs font-display font-bold text-rose-200">Failed to load transfer requests</div>
            <div className="text-xs text-rose-300/80 mt-0.5 leading-snug">{memberError}</div>
          </div>
        </div>
      )}

      {(canSeeLeadershipQueue || canSeeCouncilQueue) && (
        <div
          role="tablist"
          aria-label="Transfer request views"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-stone-800 bg-stone-900/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeViewTab === 'mine'}
            onClick={() => setActiveViewTab('mine')}
            className={`px-3.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer ${
              activeViewTab === 'mine'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200 font-medium'
            }`}
          >
            <Swap className="w-3.5 h-3.5" weight={activeViewTab === 'mine' ? 'bold' : 'regular'} />
            <span>My Transfers</span>
            {myActiveCount > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                  activeViewTab === 'mine'
                    ? 'bg-stone-950/20 text-stone-950'
                    : 'bg-stone-800 text-stone-300'
                }`}
              >
                {myActiveCount}
              </span>
            )}
          </button>

          {canSeeLeadershipQueue && (
            <button
              type="button"
              role="tab"
              aria-selected={activeViewTab === 'leadership'}
              onClick={() => setActiveViewTab('leadership')}
              className={`px-3.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeViewTab === 'leadership'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow'
                  : 'text-stone-400 hover:text-stone-200 font-medium'
              }`}
            >
              <ShieldCheck
                className="w-3.5 h-3.5"
                weight={activeViewTab === 'leadership' ? 'bold' : 'regular'}
              />
              <span>Leadership Queue</span>
              {queue.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                    activeViewTab === 'leadership'
                      ? 'bg-stone-950/20 text-stone-950'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {queue.length}
                </span>
              )}
            </button>
          )}

          {canSeeCouncilQueue && (
            <button
              type="button"
              role="tab"
              aria-selected={activeViewTab === 'council'}
              onClick={() => setActiveViewTab('council')}
              className={`px-3.5 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                activeViewTab === 'council'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow'
                  : 'text-stone-400 hover:text-stone-200 font-medium'
              }`}
            >
              <Crown className="w-3.5 h-3.5" weight={activeViewTab === 'council' ? 'bold' : 'regular'} />
              <span>Council Queue</span>
              {council.length > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold tabular-nums ${
                    activeViewTab === 'council'
                      ? 'bg-stone-950/20 text-stone-950'
                      : 'bg-sky-500/20 text-sky-300'
                  }`}
                >
                  {council.length}
                </span>
              )}
            </button>
          )}
        </div>
      )}

      {activeViewTab === 'mine' && (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Member: submit request */}
        <section className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-stone-800/80 pb-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Swap className="w-[18px] h-[18px]" weight="duotone" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-stone-100">Request a Transfer</h2>
              <p className="text-[11px] text-stone-500">
                One active request per type. Targets shown are those you are eligible to join.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-display font-bold uppercase tracking-wider text-stone-400">
                Request Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['squadron_transfer', 'group_transfer'] as TransferRequestType[]).map((t) => {
                  const optionCount =
                    t === 'group_transfer' ? targetGroupOptions.length : targetSquadronOptions.length;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setFormType(t)}
                      disabled={optionCount === 0}
                      className={`px-3 py-2 rounded-xl text-xs font-display font-bold border transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                        formType === t
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {TYPE_LABEL[t]}
                    </button>
                  );
                })}
              </div>
            </div>

            {formType === 'squadron_transfer' ? (
              <div className="space-y-2">
                <label className="text-[11px] font-display font-bold uppercase tracking-wider text-stone-400">
                  Target Squadron
                </label>
                {targetSquadronOptions.length === 0 ? (
                  <p className="text-xs text-stone-500 rounded-xl border border-stone-800 bg-stone-950/60 px-3 py-4 text-center">
                    No alternative squadrons are available.
                  </p>
                ) : (
                  <div
                    role="radiogroup"
                    aria-label="Target Squadron"
                    className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
                  >
                    {targetSquadronOptions.map((sq) => {
                      const isSelected = targetSquadronId === String(sq.id);
                      const matchedSquadron = squadronsList.find(
                        (s) =>
                          Number(s.id) === sq.id ||
                          (sq.slug && s.slug && s.slug.toLowerCase() === sq.slug.toLowerCase()) ||
                          s.name.toLowerCase() === sq.name.toLowerCase()
                      );
                      const fallbackLogo = 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';
                      const logoSrc = normalizePortalCdnUrl(
                        matchedSquadron?.emblemUrl || sq.image_url,
                        fallbackLogo
                      );

                      return (
                        <button
                          key={sq.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setTargetSquadronId(String(sq.id))}
                          className={`group relative flex flex-col items-center justify-center gap-2.5 rounded-2xl border p-3.5 text-center transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70 ${
                            isSelected
                              ? 'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/35 shadow-lg shadow-amber-950/30'
                              : 'border-stone-800 bg-stone-950/70 hover:border-stone-700 hover:bg-stone-900/80'
                          }`}
                        >
                          {isSelected && (
                            <span className="absolute top-2 right-2 text-amber-400">
                              <CheckCircle className="w-4 h-4" weight="fill" />
                            </span>
                          )}
                          <div className="w-16 h-16 flex items-center justify-center">
                            <img
                              src={logoSrc}
                              alt={sq.name}
                              onError={(e) => {
                                const target = e.currentTarget;
                                if (target.src !== fallbackLogo) {
                                  target.src = fallbackLogo;
                                }
                              }}
                              className={`max-h-full max-w-full object-contain transition-all duration-200 ${
                                isSelected
                                  ? 'grayscale-0 opacity-100 scale-110 drop-shadow-[0_4px_12px_rgba(245,158,11,0.28)]'
                                  : 'grayscale opacity-50 scale-100 group-hover:grayscale-[35%] group-hover:opacity-80 group-hover:scale-105'
                              }`}
                            />
                          </div>
                          <div className="w-full min-w-0">
                            <div
                              className={`text-xs font-display leading-tight line-clamp-2 transition-colors ${
                                isSelected
                                  ? 'text-amber-200 font-bold'
                                  : 'text-stone-400 font-semibold group-hover:text-stone-200'
                              }`}
                            >
                              {sq.name}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-[11px] font-display font-bold uppercase tracking-wider text-stone-400">
                  Target Group
                </label>
                <select
                  value={targetGroup}
                  onChange={(e) => setTargetGroup(e.target.value)}
                  className="w-full rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-sm px-3 py-2.5 focus:outline-none focus:border-amber-500/60 transition-colors cursor-pointer"
                >
                  <option value="">Select a group…</option>
                  {targetGroupOptions.map((grp) => (
                    <option key={grp.value} value={grp.value}>
                      {grp.label}
                    </option>
                  ))}
                </select>
                {targetGroupOptions.length === 0 && (
                  <p className="text-[11px] text-stone-500">No alternative groups are available.</p>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-display font-bold uppercase tracking-wider text-stone-400">
                Note (optional)
              </label>
              <textarea
                value={userNote}
                onChange={(e) => setUserNote(e.target.value)}
                rows={4}
                maxLength={1000}
                placeholder="Add an optional note for leadership…"
                className="w-full rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-sm px-3 py-2.5 focus:outline-none focus:border-amber-500/60 transition-colors resize-y"
              />
              <div className="flex items-center justify-between text-[11px] text-stone-500">
                <span>Plain text, rendered as-is.</span>
                <span className="tabular-nums">{userNote.length}/1000</span>
              </div>
            </div>

            {hasActiveRequestOfType && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                You already have an active {TYPE_LABEL[formType].toLowerCase()}. Cancel it from “My Requests” before
                submitting a new one.
              </div>
            )}

            {formError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                {formError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSubmitRequest()}
              disabled={submitDisabled}
              className="w-full px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-display font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <CircleNotch className="w-4 h-4 animate-spin" />
              ) : (
                <PaperPlaneRight className="w-4 h-4" weight="bold" />
              )}
              <span>{isSubmitting ? 'Submitting…' : 'Submit Request'}</span>
            </button>
          </div>
        </section>

        {/* Member: my requests */}
        <section className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-stone-800/80 pb-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <ArrowsClockwise className="w-[18px] h-[18px]" weight="duotone" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-stone-100">My Requests</h2>
              <p className="text-[11px] text-stone-500">History of your transfer requests.</p>
            </div>
          </div>

          {isLoadingMember && mine.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-stone-500">
              <CircleNotch className="w-6 h-6 animate-spin" />
            </div>
          ) : mine.length === 0 ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/60 px-4 py-8 text-center">
              <p className="text-sm text-stone-400">You have not submitted any transfer requests yet.</p>
            </div>
          ) : (
            <ul className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {mine.map((req) => (
                <li key={req.id} className="rounded-2xl border border-stone-800 bg-stone-950/60 px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <TypeBadge type={req.type} />
                      <span className="text-sm font-semibold text-stone-200 truncate">
                        {describeRequestTarget(req)}
                      </span>
                    </div>
                    <StatusBadge status={req.status} />
                  </div>
                  <div className="text-[11px] text-stone-500">
                    Submitted {formatRequestDate(req.created_at)}
                    {req.processed_at ? ` · Processed ${formatRequestDate(req.processed_at)}` : ''}
                  </div>
                  {req.type === 'squadron_transfer' && <SquadronApprovalTracker req={req} />}
                  {req.user_note && (
                    <p className="text-xs text-stone-400 leading-snug whitespace-pre-wrap">“{req.user_note}”</p>
                  )}
                  {req.admin_note && (
                    <p className="text-xs text-stone-500 leading-snug whitespace-pre-wrap">
                      Rejection Notes: {req.admin_note}
                    </p>
                  )}
                  {req.can_cancel && (
                    <button
                      type="button"
                      onClick={() => void handleCancelRequest(req.id)}
                      disabled={actioningId === req.id}
                      className="text-[11px] font-semibold text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {actioningId === req.id ? (
                        <CircleNotch className="w-3 h-3 animate-spin" />
                      ) : (
                        <XCircle className="w-3 h-3" />
                      )}
                      <span>Cancel request</span>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      )}

      {/* Leadership: pending squadron transfer approvals */}
      {canSeeLeadershipQueue && activeViewTab === 'leadership' && (
        <section className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
          <div className="flex items-center gap-2.5 border-b border-stone-800/80 pb-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-[18px] h-[18px]" weight="duotone" />
            </div>
            <div>
              <h2 className="font-display font-bold text-base text-stone-100">Leadership Approval Queue</h2>
              <p className="text-[11px] text-stone-500">
                Pending squadron transfers you can approve as CO/XO leadership. Actions available per request.
              </p>
            </div>
          </div>

          {queueError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {queueError}
            </div>
          )}

          {isLoadingQueue && queue.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-stone-500">
              <CircleNotch className="w-6 h-6 animate-spin" />
            </div>
          ) : queue.length === 0 ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/60 px-4 py-8 text-center">
              <p className="text-sm text-stone-400">No pending transfer requests for your approval.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-display font-bold uppercase tracking-wider text-stone-500 border-b border-stone-800">
                    <th className="px-3 py-2">Member</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Target</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Departing</th>
                    <th className="px-3 py-2">Incoming</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.map((req) => (
                    <tr key={req.id} className="border-b border-stone-800/60 hover:bg-stone-950/50 transition-colors">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-stone-200 truncate max-w-[160px]">
                          {req.requester?.name || 'Unknown'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <TypeBadge type={req.type} />
                      </td>
                      <td className="px-3 py-2.5 text-stone-300 font-medium whitespace-nowrap">
                        {describeRequestTarget(req)}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <ApprovalPill
                          state={req.departing_approval}
                          approverName={req.departing_approver?.name}
                          cancelled={req.status === 'cancelled'}
                        />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <ApprovalPill
                          state={req.incoming_approval}
                          approverName={req.incoming_approver?.name}
                          cancelled={req.status === 'cancelled'}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {req.can_approve_departing && (
                            <button
                              type="button"
                              onClick={() => void handleApprove(req.id, 'departing')}
                              disabled={actioningId === req.id}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {actioningId === req.id ? (
                                <CircleNotch className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle className="w-3 h-3" weight="bold" />
                              )}
                              <span>Approve Departing</span>
                            </button>
                          )}
                          {req.can_approve_incoming && (
                            <button
                              type="button"
                              onClick={() => void handleApprove(req.id, 'incoming')}
                              disabled={actioningId === req.id}
                              className="px-2.5 py-1 rounded-lg bg-sky-600/90 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {actioningId === req.id ? (
                                <CircleNotch className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle className="w-3 h-3" weight="bold" />
                              )}
                              <span>Approve Incoming</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Council: process / reject queue */}
      {canSeeCouncilQueue && activeViewTab === 'council' && (
        <section className="rounded-3xl border border-stone-800 bg-stone-900/90 p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-stone-800/80 pb-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <Crown className="w-[18px] h-[18px]" weight="duotone" />
              </div>
              <div>
                <h2 className="font-display font-bold text-base text-stone-100">Council Queue</h2>
                <p className="text-[11px] text-stone-500">
                  Council review: reject with a note, or process approved requests.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCouncilScope('process')}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-display font-bold border transition-colors cursor-pointer ${
                  councilScope === 'process'
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                Council Queue
              </button>
              {canViewAllCouncil && (
                <button
                  type="button"
                  onClick={() => setCouncilScope('all')}
                  className={`px-3 py-1.5 rounded-lg text-[11px] font-display font-bold border transition-colors cursor-pointer ${
                    councilScope === 'all'
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  All Requests
                </button>
              )}
            </div>
          </div>

          {processNote && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs text-sky-200 flex items-start justify-between gap-2">
              <span className="leading-snug">{processNote}</span>
              <button
                type="button"
                onClick={() => setProcessNote(null)}
                className="p-0.5 rounded hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                aria-label="Dismiss note"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {councilError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {councilError}
            </div>
          )}

          {isLoadingCouncil && council.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-stone-500">
              <CircleNotch className="w-6 h-6 animate-spin" />
            </div>
          ) : council.length === 0 ? (
            <div className="rounded-2xl border border-stone-800 bg-stone-950/60 px-4 py-8 text-center">
              <p className="text-sm text-stone-400">
                {councilScope === 'process'
                  ? 'No requests are waiting for council processing.'
                  : 'No transfer requests found.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[11px] font-display font-bold uppercase tracking-wider text-stone-500 border-b border-stone-800">
                    <th className="px-3 py-2">Member</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Target</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Submitted</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {council.map((req) => (
                    <tr key={req.id} className="border-b border-stone-800/60 hover:bg-stone-950/50 transition-colors">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-stone-200 truncate max-w-[160px]">
                          {req.requester?.name || 'Unknown'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <TypeBadge type={req.type} />
                      </td>
                      <td className="px-3 py-2.5 text-stone-300 font-medium whitespace-nowrap">
                        {describeRequestTarget(req)}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusBadge status={req.status} />
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-stone-500 whitespace-nowrap">
                        {formatRequestDate(req.created_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {req.can_reject && (
                            <button
                              type="button"
                              onClick={() => openRejectModal(req)}
                              disabled={actioningId === req.id}
                              className="px-2.5 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="w-3 h-3" weight="bold" />
                              <span>Reject</span>
                            </button>
                          )}
                          {req.can_process && (
                            <button
                              type="button"
                              onClick={() => void handleProcess(req.id)}
                              disabled={actioningId === req.id}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {actioningId === req.id ? (
                                <CircleNotch className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle className="w-3 h-3" weight="bold" />
                              )}
                              <span>Process</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Council reject confirmation modal */}
      {rejectModal &&
        createPortal(
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-3xl border border-stone-800 bg-stone-950 shadow-2xl space-y-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-base text-stone-100">Reject Transfer Request</h3>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    The member will be notified of the rejection. This cannot be undone.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectModal(null)}
                  className="p-1.5 rounded-lg hover:bg-stone-900 text-stone-400 hover:text-stone-200 transition-colors cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-stone-800 bg-stone-900/60 px-4 py-3 space-y-1 text-xs">
                <div className="text-stone-300">
                  <span className="font-semibold">{rejectModal.request.requester?.name || 'Unknown'}</span>
                </div>
                <div className="text-stone-400 flex items-center gap-1.5">
                  <TypeBadge type={rejectModal.request.type} />
                  <span>{describeRequestTarget(rejectModal.request)}</span>
                </div>
                {rejectModal.request.user_note && (
                  <div className="text-stone-400 italic whitespace-pre-wrap">“{rejectModal.request.user_note}”</div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-display font-bold uppercase tracking-wider text-stone-400">
                  Rejection note (optional)
                </label>
                <textarea
                  value={rejectNote}
                  onChange={(e) => setRejectNote(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="Add an optional note recorded on the request…"
                  className="w-full rounded-xl bg-stone-900 border border-stone-800 text-stone-200 text-sm px-3 py-2.5 focus:outline-none focus:border-amber-500/60 transition-colors resize-y"
                />
              </div>

              {rejectError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {rejectError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectModal(null)}
                  className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleRejectSubmit()}
                  disabled={isRejecting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isRejecting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                  <span>Reject Request</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Floating toast feedback */}
      {toast &&
        createPortal(
          <div className="fixed bottom-5 right-5 z-[120] max-w-sm animate-in fade-in slide-in-from-bottom-3 duration-200">
            <div
              className={`flex items-start gap-3 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-md ${
                toast.level === 'success'
                  ? 'bg-emerald-950/95 border-emerald-500/40 text-emerald-100'
                  : toast.level === 'info'
                    ? 'bg-sky-950/95 border-sky-500/40 text-sky-100'
                    : 'bg-red-950/95 border-red-500/40 text-red-100'
              }`}
            >
              {toast.level === 'error' ? (
                <WarningCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" weight="fill" />
              ) : (
                <CheckCircle className="w-5 h-5 shrink-0 mt-0.5" weight="fill" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-display font-bold">{toast.title}</div>
                <div className="text-xs opacity-90 mt-0.5 leading-snug">{toast.message}</div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 rounded-lg hover:bg-white/10 text-current opacity-70 hover:opacity-100 transition-opacity cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

const StatCard: React.FC<{ label: string; value: number | string; tone: 'amber' | 'sky' | 'emerald' | 'rose' | 'stone' }> = ({
  label,
  value,
  tone,
}) => {
  const toneClasses: Record<string, string> = {
    amber: 'text-amber-300 border-amber-500/30 bg-amber-500/5',
    sky: 'text-sky-300 border-sky-500/30 bg-sky-500/5',
    emerald: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/5',
    rose: 'text-rose-300 border-rose-500/30 bg-rose-500/5',
    stone: 'text-stone-300 border-stone-700/60 bg-stone-500/5',
  };
  return (
    <div className={`rounded-2xl border px-4 py-3 ${toneClasses[tone]}`}>
      <div className="text-[11px] font-display font-bold uppercase tracking-wider opacity-80">{label}</div>
      <div className="text-2xl font-display font-bold tabular-nums mt-0.5">{value}</div>
    </div>
  );
};