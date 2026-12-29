import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  EyeSlash,
  MagnifyingGlass,
  PencilSimple,
  PushPin,
  Sparkle,
  Trash,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import { AvatarImage } from '../../components/AvatarImage';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { MarkdownViewer } from '../../components/MarkdownViewer';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  approveMemberNote,
  fetchKudosReviewQueue,
  rejectMemberNote,
  restoreMemberNote,
} from '../../services/memberNotesService';
import { KudosReviewQueueCounts, MemberNoteCategory, MemberNoteItem } from '../../types';
import { formatShortDate } from '../../utils/formatters';

interface KudosReviewQueueTabProps {
  onOpenMember: (memberId: number) => void;
}

type QueueSubTab = 'pending' | 'vetoed' | 'rejected' | 'deleted';

const DEFAULT_QUEUE_COUNTS: KudosReviewQueueCounts = {
  pending: 0,
  vetoed: 0,
  rejected: 0,
  deleted: 0,
  all_audit: 0,
};

export const KudosReviewQueueTab: React.FC<KudosReviewQueueTabProps> = ({ onOpenMember }) => {
  const { settings, userSession, refreshPendingKudosCount } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [subTab, setSubTab] = useState<QueueSubTab>('pending');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemberNoteCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState<MemberNoteItem[]>([]);
  const [counts, setCounts] = useState<KudosReviewQueueCounts>(DEFAULT_QUEUE_COUNTS);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [editApproveTarget, setEditApproveTarget] = useState<MemberNoteItem | null>(null);
  const [approveTitle, setApproveTitle] = useState('');
  const [approveBody, setApproveBody] = useState('');
  const [approvePinned, setApprovePinned] = useState(false);
  const [approveXpBonus, setApproveXpBonus] = useState('1000');

  const [rejectTarget, setRejectTarget] = useState<MemberNoteItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadQueue = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchKudosReviewQueue(
        baseUrl,
        {
          tab: subTab,
          category: subTab === 'pending' ? 'all' : categoryFilter,
          search: searchQuery,
        },
        userSession?.accessToken
      );
      setNotes(res.notes || []);
      setCounts(res.counts || DEFAULT_QUEUE_COUNTS);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load Bravo Zulu review queue.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, categoryFilter, searchQuery, subTab, userSession?.accessToken]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handleQuickApprove = async (note: MemberNoteItem) => {
    setBusyId(note.id);
    setErrorMessage(null);
    try {
      await approveMemberNote(baseUrl, note.id, { xp_bonus: 1000 }, userSession?.accessToken);
      setFeedbackMessage(
        `Approved Bravo Zulu for ${note.subject?.callsign || 'member'} and sent one-time notification.`
      );
      await loadQueue();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to approve nomination.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEditApproveSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editApproveTarget) return;
    setBusyId(editApproveTarget.id);
    setErrorMessage(null);
    try {
      await approveMemberNote(
        baseUrl,
        editApproveTarget.id,
        {
          title: approveTitle.trim() || null,
          body: approveBody.trim(),
          is_pinned: approvePinned,
          xp_bonus: Math.max(0, Math.floor(Number(approveXpBonus) || 0)),
        },
        userSession?.accessToken
      );
      setEditApproveTarget(null);
      setFeedbackMessage('Edited & approved Bravo Zulu commendation.');
      await loadQueue();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to approve nomination.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyId(rejectTarget.id);
    setErrorMessage(null);
    try {
      await rejectMemberNote(
        baseUrl,
        rejectTarget.id,
        rejectReason.trim() || null,
        userSession?.accessToken
      );
      setRejectTarget(null);
      setRejectReason('');
      setFeedbackMessage('Bravo Zulu nomination rejected.');
      await loadQueue();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reject nomination.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (note: MemberNoteItem) => {
    setBusyId(note.id);
    setErrorMessage(null);
    try {
      await restoreMemberNote(baseUrl, note.id, userSession?.accessToken);
      setFeedbackMessage(
        `Restored ${note.category_label} note for ${note.subject?.callsign || 'member'}.`
      );
      await loadQueue();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to restore note.');
    } finally {
      setBusyId(null);
    }
  };

  const subTabs: Array<{
    id: QueueSubTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'pending',
      label: 'Pending Review',
      count: counts.pending,
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    {
      id: 'vetoed',
      label: 'Vetoed / Hidden',
      count: counts.vetoed,
      icon: <EyeSlash className="w-3.5 h-3.5" />,
    },
    {
      id: 'rejected',
      label: 'Rejected',
      count: counts.rejected,
      icon: <XCircle className="w-3.5 h-3.5" />,
    },
    {
      id: 'deleted',
      label: 'Deleted (Audit)',
      count: counts.deleted,
      icon: <Trash className="w-3.5 h-3.5" />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <Sparkle weight="duotone" className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-display font-bold uppercase tracking-wider text-amber-400">
                Council Bravo Zulu Review &amp; Audit Queue
              </h2>
              <p className="text-xs text-stone-400">
                Review peer Bravo Zulu nominations, manage Council vetoes, and restore hidden or deleted records.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadQueue()}
            disabled={isLoading}
            className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh Queue</span>
          </button>
        </div>

        {/* Sub-tab + filter controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {subTabs.map((t) => {
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                      : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                      active
                        ? 'bg-stone-950/20 text-stone-950'
                        : t.id === 'pending' && t.count > 0
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab !== 'pending' && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | MemberNoteCategory)}
                className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-200"
              >
                <option value="all">All Categories</option>
                <option value="kudos">Bravo Zulu</option>
                <option value="instructor">Instructor Evaluation</option>
                <option value="instructor_note">Instructor Note</option>
                <option value="leadership">Leadership</option>
                <option value="administrative">Administrative</option>
              </select>
            )}

            <div className="relative w-full sm:w-64">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search pilot, nominator, text..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-200 placeholder:text-stone-500"
              />
            </div>
          </div>
        </div>

        {feedbackMessage && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{feedbackMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackMessage(null)}
              className="text-emerald-300/70 hover:text-emerald-200 text-xs cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {isLoading ? (
          <div className="py-10 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
            <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
            <span>Loading queue...</span>
          </div>
        ) : notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-8 text-center space-y-1">
            <div className="text-sm font-display font-semibold text-stone-200">
              {subTab === 'pending'
                ? 'No Bravo Zulu nominations awaiting review'
                : 'No entries in this audit view'}
            </div>
            <div className="text-xs text-stone-500">
              {subTab === 'pending'
                ? 'Peer nominations submitted by members appear here for Council approval.'
                : 'Try switching tabs or clearing your search filter.'}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {notes.map((note) => {
              const isBusy = busyId === note.id;
              return (
                <div
                  key={note.id}
                  className="rounded-xl border border-stone-800 bg-stone-950/80 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <AvatarImage
                        src={note.subject?.avatar_url}
                        alt={note.subject?.callsign || 'Member'}
                        className="w-9 h-9 rounded-xl object-cover border border-stone-700 shrink-0"
                        fallback={
                          <span className="w-9 h-9 rounded-xl bg-stone-900 border border-stone-700 inline-block shrink-0" />
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {note.subject ? (
                            <button
                              type="button"
                              onClick={() => onOpenMember(note.subject!.id)}
                              className="font-display font-bold text-sm text-amber-300 hover:text-amber-200 underline-offset-2 hover:underline cursor-pointer"
                            >
                              {note.subject.callsign}
                            </button>
                          ) : (
                            <span className="font-display font-bold text-sm text-stone-200">
                              Member #{note.user_id}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-[11px] font-semibold text-stone-300">
                            {note.category_label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] text-stone-400">
                            {note.visibility_label}
                          </span>
                          {(note.is_edited || note.edited_at) && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/35 text-amber-300 text-[11px] font-semibold"
                              title={
                                note.edited_at
                                  ? `Edited ${formatShortDate(note.edited_at)}${note.editor && note.editor.id !== note.author_id ? ` by ${note.editor.callsign}` : ''}`
                                  : 'Edited'
                              }
                            >
                              <PencilSimple className="w-3 h-3" />
                              <span>Edited</span>
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-stone-400">
                          Submitted by{' '}
                          <strong className="text-stone-200">
                            {note.author?.callsign || 'Member'}
                          </strong>
                          {note.created_at ? ` • ${formatShortDate(note.created_at)}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {note.can_approve && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleQuickApprove(note)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle weight="bold" className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setEditApproveTarget(note);
                              setApproveTitle(note.title || '');
                              setApproveBody(note.body || '');
                              setApprovePinned(Boolean(note.is_pinned));
                              setApproveXpBonus('1000');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <PencilSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>Edit &amp; Approve</span>
                          </button>
                        </>
                      )}

                      {note.can_reject && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTarget(note);
                            setRejectReason('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}

                      {note.can_restore && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(note)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-900/70 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <ArrowCounterClockwise className="w-3.5 h-3.5" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {note.title && (
                    <div className="font-display font-bold text-sm text-stone-100">
                      {note.title}
                    </div>
                  )}

                  <MarkdownViewer content={note.body} compact />

                  {note.veto_reason && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                      <span className="font-semibold">Veto Reason:</span> {note.veto_reason}
                      {note.vetoer && (
                        <span className="text-rose-300/80"> — {note.vetoer.callsign}</span>
                      )}
                    </div>
                  )}

                  {note.rejection_reason && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                      <span className="font-semibold">Rejection Reason:</span> {note.rejection_reason}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit & Approve Modal */}
      <FloatingModalWindow
        isOpen={Boolean(editApproveTarget)}
        onClose={() => setEditApproveTarget(null)}
        closeDisabled={busyId !== null}
        title={`Edit & Approve — ${editApproveTarget?.subject?.callsign || 'Member'}`}
        subtitle="Refine wording or pin before publishing Bravo Zulu"
        icon={<CheckCircle weight="duotone" className="w-5 h-5 text-emerald-400" />}
        defaultWidth={760}
        defaultHeight={680}
        minWidth={500}
        minHeight={420}
        onSubmit={handleEditApproveSubmit}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
              Headline (Optional)
            </label>
            <input
              type="text"
              value={approveTitle}
              onChange={(e) => setApproveTitle(e.target.value)}
              maxLength={160}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-sm text-stone-100"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                Commendation Text <span className="text-rose-400">*</span>
              </label>
              <span className="text-[11px] font-mono text-stone-500">{approveBody.length}/4000</span>
            </div>
            <MarkdownEditor
              value={approveBody}
              onChange={setApproveBody}
              minHeightClass="min-h-[200px]"
              maxLength={4000}
              disabled={busyId !== null}
              required
              compactPreview
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-amber-300">
              XP Bonus (optional)
            </label>
            <input
              type="number"
              min={0}
              max={50000}
              step={100}
              value={approveXpBonus}
              onChange={(e) => setApproveXpBonus(e.target.value)}
              placeholder="1000"
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-sm font-mono text-stone-100"
            />
            <p className="text-[11px] text-stone-500">
              Defaults to 1,000 XP. Set to 0 to approve without an XP bonus.
            </p>
          </div>
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-950/70 border border-stone-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={approvePinned}
              onChange={(e) => setApprovePinned(e.target.checked)}
              className="rounded border-stone-700 bg-stone-900 text-amber-500"
            />
            <PushPin className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-stone-200 font-medium">Pin on public profile</span>
          </label>
        </div>
        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setEditApproveTarget(null)}
            className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busyId !== null || approveBody.trim().length < 3}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-display font-bold cursor-pointer disabled:opacity-50"
          >
            Approve &amp; Publish
          </button>
        </div>
      </FloatingModalWindow>

      {/* Reject Modal */}
      <FloatingModalWindow
        isOpen={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        closeDisabled={busyId !== null}
        title="Reject Bravo Zulu Nomination"
        subtitle="Rejected nominations remain hidden from public and subject records."
        icon={<XCircle weight="duotone" className="w-5 h-5 text-rose-400" />}
        defaultWidth={540}
        defaultHeight={380}
        minWidth={400}
        minHeight={280}
        onSubmit={handleRejectSubmit}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
              Rejection Reason (Optional, Council audit only)
            </label>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Optional internal note..."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-rose-500/60 focus:outline-none text-sm text-stone-100"
            />
          </div>
        </div>
        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setRejectTarget(null)}
            className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busyId !== null}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold cursor-pointer disabled:opacity-50"
          >
            Reject Nomination
          </button>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
