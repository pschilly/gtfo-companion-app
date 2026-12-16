import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTilt,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  DiscordLogo,
  FileText,
  Globe,
  MagnifyingGlass,
  ShieldCheck,
  User,
  UserPlus,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { AvatarImage } from '../../components/AvatarImage';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  approveRosterApplicant,
  denyRosterApplicant,
} from '../../services/taskforceService';
import { EnlistmentApplicant } from '../../types';
import { formatShortDate } from '../../utils/formatters';

interface RosterApplicantsTabProps {
  applicants: EnlistmentApplicant[];
  isLoading: boolean;
  error: string | null;
  canProcess: boolean;
  initialApplicantId?: number | null;
  onClearInitialApplicantId?: () => void;
  onRefresh: () => Promise<void>;
  onProcessed: (applicantId: number, action: 'approved' | 'denied') => Promise<void>;
}

export const RosterApplicantsTab: React.FC<RosterApplicantsTabProps> = ({
  applicants,
  isLoading,
  error,
  canProcess,
  initialApplicantId,
  onClearInitialApplicantId,
  onRefresh,
  onProcessed,
}) => {
  const { settings, userSession, addLog, addNotification } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedApplicant, setSelectedApplicant] = useState<EnlistmentApplicant | null>(null);
  const [confirmMode, setConfirmMode] = useState<'none' | 'approve' | 'deny'>('none');
  const [denyReason, setDenyReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'info';
    text: string;
  } | null>(null);

  // Auto-open a specific applicant when navigated from a notification
  useEffect(() => {
    if (!initialApplicantId || applicants.length === 0) return;
    const match = applicants.find((a) => a.id === initialApplicantId);
    if (match) {
      setSelectedApplicant(match);
      setConfirmMode('none');
      setDenyReason('');
      setActionError(null);
      onClearInitialApplicantId?.();
    }
  }, [initialApplicantId, applicants, onClearInitialApplicantId]);

  const filteredApplicants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return applicants;
    return applicants.filter((a) => {
      return (
        a.callsign.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.discord_id && a.discord_id.toLowerCase().includes(q)) ||
        (a.airframe_name && a.airframe_name.toLowerCase().includes(q)) ||
        (a.timezone && a.timezone.toLowerCase().includes(q)) ||
        (a.how_found && a.how_found.toLowerCase().includes(q)) ||
        (a.how_found_detail && a.how_found_detail.toLowerCase().includes(q))
      );
    });
  }, [applicants, searchQuery]);

  const openReviewModal = (applicant: EnlistmentApplicant) => {
    setSelectedApplicant(applicant);
    setConfirmMode('none');
    setDenyReason('');
    setActionError(null);
  };

  const closeReviewModal = () => {
    if (isProcessing) return;
    setSelectedApplicant(null);
    setConfirmMode('none');
    setDenyReason('');
    setActionError(null);
  };

  const handleApprove = async () => {
    if (!selectedApplicant || !canProcess || isProcessing) return;
    setIsProcessing(true);
    setActionError(null);
    try {
      const res = await approveRosterApplicant(
        baseUrl,
        selectedApplicant.id,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to approve application.');
      }

      const callsign = selectedApplicant.callsign || selectedApplicant.name;
      addLog('success', 'PORTAL', `Approved enlistment application for ${callsign}.`);
      addNotification({
        title: 'Application Approved',
        message: `${callsign} has been approved and queued for 42nd Holding Squadron onboarding.`,
        category: 'app',
        actionTab: 'roster',
        fingerprint: `applicant_approved:${selectedApplicant.id}:${Date.now()}`,
      });
      setFeedbackBanner({
        type: 'success',
        text: `${callsign}'s application has been approved. Member onboarding and Discord notices have been dispatched.`,
      });
      const processedId = selectedApplicant.id;
      setSelectedApplicant(null);
      setConfirmMode('none');
      await onProcessed(processedId, 'approved');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      addLog('error', 'PORTAL', `Failed to approve application: ${msg}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDeny = async () => {
    if (!selectedApplicant || !canProcess || isProcessing) return;
    setIsProcessing(true);
    setActionError(null);
    try {
      const res = await denyRosterApplicant(
        baseUrl,
        selectedApplicant.id,
        denyReason.trim() || undefined,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to deny application.');
      }

      const callsign = selectedApplicant.callsign || selectedApplicant.name;
      addLog('info', 'PORTAL', `Denied enlistment application for ${callsign}.`);
      setFeedbackBanner({
        type: 'info',
        text: `${callsign}'s application has been denied and removed from the queue.`,
      });
      const processedId = selectedApplicant.id;
      setSelectedApplicant(null);
      setConfirmMode('none');
      setDenyReason('');
      await onProcessed(processedId, 'denied');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActionError(msg);
      addLog('error', 'PORTAL', `Failed to deny application: ${msg}`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header / Filter Bar */}
      <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <UserPlus className="w-4 h-4" weight="duotone" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-bold text-sm text-stone-100">
              S1 Enlistment Applications
            </h3>
            <p className="text-xs text-stone-400">
              Review and process incoming Task Force applications from Discord and the web portal.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="relative">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search applicants..."
              className="pl-8 pr-3 py-1.5 w-52 rounded-lg bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-200 placeholder:text-stone-500"
            />
          </div>

          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={isLoading}
            className="px-3 py-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>{isLoading ? 'Loading...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 text-xs ${
            feedbackBanner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-stone-900 border-stone-700 text-stone-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle
              className={`w-4 h-4 shrink-0 ${
                feedbackBanner.type === 'success' ? 'text-emerald-400' : 'text-amber-400'
              }`}
              weight="fill"
            />
            <span>{feedbackBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="p-1 rounded-lg hover:bg-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending Applicants List */}
      {isLoading && applicants.length === 0 ? (
        <div className="py-16 rounded-2xl border border-stone-800 bg-stone-900/50 text-center space-y-2">
          <CircleNotch className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
          <p className="text-xs text-stone-400">Loading pending applications...</p>
        </div>
      ) : filteredApplicants.length === 0 ? (
        <div className="py-14 px-6 rounded-2xl border border-dashed border-stone-800 bg-stone-900/40 text-center space-y-2">
          <ShieldCheck className="w-9 h-9 text-stone-600 mx-auto" weight="duotone" />
          <p className="font-display font-bold text-sm text-stone-200">
            {searchQuery.trim() ? 'No matching applicants' : 'No Pending Applications'}
          </p>
          <p className="text-xs text-stone-400 max-w-sm mx-auto">
            {searchQuery.trim()
              ? 'Try clearing your search filter to view all pending applications.'
              : 'All incoming enlistment applications have been processed.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredApplicants.map((applicant) => {
            const isDiscordSource = applicant.source === 'discord_modal';
            return (
              <div
                key={applicant.id}
                className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/40 transition-all flex flex-col gap-3 shadow-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarImage
                      src={applicant.avatar}
                      alt={applicant.callsign}
                      className="w-11 h-11 rounded-xl object-cover border border-stone-700 shrink-0"
                      fallback={
                        <div className="w-11 h-11 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
                          <User className="w-5 h-5 text-stone-500" />
                        </div>
                      }
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="font-display font-bold text-base text-stone-100 truncate">
                          {applicant.callsign || applicant.name}
                        </h4>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                            isDiscordSource
                              ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-300'
                              : 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                          }`}
                        >
                          {isDiscordSource ? (
                            <>
                              <DiscordLogo className="w-3 h-3" weight="fill" />
                              <span>Discord</span>
                            </>
                          ) : (
                            <>
                              <Globe className="w-3 h-3" />
                              <span>Web Portal</span>
                            </>
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-400 mt-0.5 font-mono">
                        {applicant.discord_id && <span>ID: {applicant.discord_id}</span>}
                        {applicant.applied_at && (
                          <>
                            <span className="text-stone-600">&bull;</span>
                            <span className="inline-flex items-center gap-1 font-sans">
                              <Clock className="w-3 h-3 text-stone-500" />
                              Applied {formatShortDate(applicant.applied_at)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openReviewModal(applicant)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" weight="bold" />
                    <span>Review</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-stone-800/80 text-xs">
                  <div className="p-2.5 rounded-lg bg-stone-950/70 border border-stone-800/70">
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Preferred Airframe
                    </div>
                    <div className="mt-0.5 text-stone-200 font-medium flex items-center gap-1.5 truncate">
                      <AirplaneTilt className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="truncate">{applicant.airframe_name || 'None Specified'}</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-950/70 border border-stone-800/70">
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Timezone
                    </div>
                    <div className="mt-0.5 text-stone-200 font-mono text-[11px] truncate">
                      {applicant.timezone || 'UTC'}
                    </div>
                  </div>
                </div>

                {(applicant.how_found || applicant.how_found_detail) && (
                  <div className="text-xs text-stone-400 bg-stone-950/50 rounded-lg px-3 py-2 border border-stone-800/60">
                    <span className="text-stone-500 font-semibold">How Found: </span>
                    <span className="text-stone-300">
                      {[applicant.how_found, applicant.how_found_detail]
                        .filter(Boolean)
                        .join(' — ')}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Review / Process Application Modal */}
      {selectedApplicant &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 z-[1460] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={`Review application for ${selectedApplicant.callsign}`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden flex flex-col"
            >
              {/* Modal Header */}
              <div className="px-5 py-4 bg-stone-950 border-b border-stone-800 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                    <UserPlus className="w-4 h-4" weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-base text-stone-100 truncate">
                      Application: {selectedApplicant.callsign || selectedApplicant.name}
                    </h3>
                    <p className="text-xs text-stone-400">
                      Review details and approve or deny this enlistment application.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeReviewModal}
                  disabled={isProcessing}
                  className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-40"
                  aria-label="Close application review"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {actionError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-start gap-2">
                    <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{actionError}</span>
                  </div>
                )}

                {/* Details Grid */}
                <div className="rounded-xl bg-stone-950/80 border border-stone-800 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Callsign / Name
                    </div>
                    <div className="text-stone-100 font-semibold mt-0.5">
                      {selectedApplicant.callsign || selectedApplicant.name}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Discord ID
                    </div>
                    <div className="text-stone-200 font-mono mt-0.5">
                      {selectedApplicant.discord_id || 'N/A'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Preferred Airframe
                    </div>
                    <div className="text-amber-300 font-semibold mt-0.5">
                      {selectedApplicant.airframe_name || 'None Specified'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Timezone
                    </div>
                    <div className="text-stone-200 font-mono mt-0.5">
                      {selectedApplicant.timezone || 'UTC'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Applied On
                    </div>
                    <div className="text-stone-200 mt-0.5">
                      {selectedApplicant.applied_at
                        ? formatShortDate(selectedApplicant.applied_at)
                        : 'Unknown'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      Source
                    </div>
                    <div className="text-stone-200 mt-0.5">
                      {selectedApplicant.source === 'discord_modal'
                        ? 'Discord #enlist-here Modal'
                        : 'Web Portal'}
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold">
                      How Found
                    </div>
                    <div className="text-stone-200 mt-0.5">
                      {[selectedApplicant.how_found, selectedApplicant.how_found_detail]
                        .filter(Boolean)
                        .join(' — ') || 'Not specified'}
                    </div>
                  </div>
                </div>

                {/* Agreements Strip */}
                <div className="flex flex-wrap gap-2">
                  {[
                    ['18+ Years Old', selectedApplicant.agreements.over_18],
                    ['English Proficient', selectedApplicant.agreements.english_proficiency],
                    ['Read Charter', selectedApplicant.agreements.read_charter],
                    ['Agreed to CoC', selectedApplicant.agreements.agreed_coc],
                  ].map(([label, checked]) => (
                    <span
                      key={String(label)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                        checked
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : 'bg-stone-950 border-stone-800 text-stone-500'
                      }`}
                    >
                      <CheckCircle className="w-3.5 h-3.5" weight={checked ? 'fill' : 'regular'} />
                      <span>{label}</span>
                    </span>
                  ))}
                </div>

                {/* Approval Effects Info */}
                {confirmMode === 'approve' ? (
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 p-4 space-y-2.5">
                    <h4 className="font-display font-bold text-sm text-emerald-300">
                      Confirm Approval for {selectedApplicant.callsign || selectedApplicant.name}
                    </h4>
                    <ul className="list-disc list-inside text-xs text-stone-300 space-y-1">
                      <li>Assigns the Member role and attaches preferred airframe in training</li>
                      <li>Posts welcome and next-steps notices in Discord</li>
                      <li>Sends acceptance Discord DM and updates Discord nickname</li>
                      <li>Removes the recruitment thread and adds to the active Roster</li>
                    </ul>
                  </div>
                ) : confirmMode === 'deny' ? (
                  <div className="rounded-xl bg-red-500/10 border border-red-500/35 p-4 space-y-3">
                    <h4 className="font-display font-bold text-sm text-red-300">
                      Confirm Denial for {selectedApplicant.callsign || selectedApplicant.name}
                    </h4>
                    <p className="text-xs text-stone-300">
                      This clears the pending application, logs the denial in their service record,
                      updates the Discord recruitment thread, and sends a denial DM.
                    </p>
                    <div className="space-y-1">
                      <label
                        htmlFor="applicant-deny-reason"
                        className="block text-[11px] font-semibold text-stone-300"
                      >
                        Optional Note / Reason
                      </label>
                      <textarea
                        id="applicant-deny-reason"
                        value={denyReason}
                        onChange={(e) => setDenyReason(e.target.value)}
                        rows={2}
                        maxLength={1000}
                        placeholder="Optional feedback or internal note..."
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-red-500/60 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-stone-950/60 border border-stone-800 p-3.5 text-xs text-stone-400">
                    <p className="font-semibold text-stone-300 mb-1">When approved:</p>
                    <ul className="list-disc list-inside space-y-0.5">
                      <li>Member is transferred to 42nd Holding Squadron &amp; granted Member role</li>
                      <li>Welcome &amp; qualifications notifications are posted on Discord</li>
                      <li>Acceptance DM is sent and Discord callsign nickname is updated</li>
                    </ul>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 bg-stone-950 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (confirmMode !== 'none') {
                      setConfirmMode('none');
                      setActionError(null);
                    } else {
                      closeReviewModal();
                    }
                  }}
                  disabled={isProcessing}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 transition-colors cursor-pointer disabled:opacity-40"
                >
                  {confirmMode !== 'none' ? 'Back' : 'Close'}
                </button>

                {canProcess && (
                  <div className="flex items-center gap-2.5">
                    {confirmMode === 'none' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmMode('deny')}
                          className="px-4 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" weight="duotone" />
                          <span>Deny Application</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmMode('approve')}
                          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <CheckCircle className="w-4 h-4" weight="fill" />
                          <span>Approve Application</span>
                        </button>
                      </>
                    )}

                    {confirmMode === 'approve' && (
                      <button
                        type="button"
                        onClick={() => void handleApprove()}
                        disabled={isProcessing}
                        className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isProcessing ? (
                          <>
                            <CircleNotch className="w-4 h-4 animate-spin" />
                            <span>Approving...</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle className="w-4 h-4" weight="fill" />
                            <span>Confirm Approval</span>
                          </>
                        )}
                      </button>
                    )}

                    {confirmMode === 'deny' && (
                      <button
                        type="button"
                        onClick={() => void handleDeny()}
                        disabled={isProcessing}
                        className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {isProcessing ? (
                          <>
                            <CircleNotch className="w-4 h-4 animate-spin" />
                            <span>Denying...</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-4 h-4" weight="fill" />
                            <span>Confirm Denial</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
