import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  EyeSlash,
  GraduationCap,
  Lock,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  Plus,
  PushPin,
  ShieldCheck,
  ShieldStar,
  Sparkle,
  Trash,
  WarningCircle,
  XCircle,
} from '@phosphor-icons/react';
import { AvatarImage } from '../../components/AvatarImage';
import { EvaluationFormBuilder, parseEvaluationMarkdown } from '../../components/EvaluationFormBuilder';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { MarkdownViewer } from '../../components/MarkdownViewer';
import { MemberNoteCommentsSection } from '../../components/MemberNoteCommentsSection';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  EvaluationTemplateMetric,
  fetchQualificationsFull,
} from '../../services/qualificationService';
import {
  approveMemberNote,
  createMemberNote,
  deleteMemberNote,
  fetchMemberNotes,
  fetchMentionableStaff,
  MentionableStaffItem,
  purgeMemberNote,
  rejectMemberNote,
  restoreMemberNote,
  toggleMemberNotePin,
  updateMemberNote,
  vetoMemberNote,
} from '../../services/memberNotesService';
import {
  MemberNoteCategory,
  MemberNoteItem,
  MemberNotesCounts,
  MemberNotesSubjectPermissions,
} from '../../types';
import { formatShortDate } from '../../utils/formatters';

interface MemberNotesPanelProps {
  memberId: number;
  memberCallsign: string;
  onChanged?: () => Promise<void>;
}

type AuditStatusFilter =
  | 'active'
  | 'pending_review'
  | 'hidden'
  | 'rejected'
  | 'deleted'
  | 'audit';

const DEFAULT_COUNTS: MemberNotesCounts = {
  all: 0,
  administrative: 0,
  leadership: 0,
  instructor: 0,
  instructor_note: 0,
  kudos: 0,
  pinned: 0,
  pending_review: 0,
  rejected: 0,
  hidden: 0,
  deleted: 0,
};

const CATEGORY_META: Record<
  MemberNoteCategory,
  {
    label: string;
    visibilityBadge: string;
    visibilityDesc: string;
    badgeClass: string;
    visibilityClass: string;
    icon: React.ReactNode;
  }
> = {
  administrative: {
    label: 'Administrative',
    visibilityBadge: 'Private (Admin Only)',
    visibilityDesc: 'Visible only to Council & Admins. Never visible to the subject member.',
    badgeClass: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
    visibilityClass: 'bg-rose-950/70 border-rose-500/40 text-rose-200',
    icon: <Lock weight="duotone" className="w-3.5 h-3.5" />,
  },
  leadership: {
    label: 'Leadership',
    visibilityBadge: 'Private (Leadership)',
    visibilityDesc: 'Visible to Squadron Leadership & Council. Never visible to the subject member.',
    badgeClass: 'bg-violet-500/15 border-violet-500/35 text-violet-300',
    visibilityClass: 'bg-violet-950/70 border-violet-500/40 text-violet-200',
    icon: <ShieldStar weight="duotone" className="w-3.5 h-3.5" />,
  },
  instructor: {
    label: 'Instructor Evaluation',
    visibilityBadge: 'Staff & Subject',
    visibilityDesc: 'Visible to all Staff (Specialists, Instructors, Leadership & Council) and the subject member in their Dossier.',
    badgeClass: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
    visibilityClass: 'bg-sky-950/70 border-sky-500/40 text-sky-200',
    icon: <GraduationCap weight="duotone" className="w-3.5 h-3.5" />,
  },
  instructor_note: {
    label: 'Instructor Note',
    visibilityBadge: 'Private (Instructor)',
    visibilityDesc: 'Visible to Instructors, Squadron Leadership & Council. Never visible to the subject member.',
    badgeClass: 'bg-teal-500/15 border-teal-500/35 text-teal-300',
    visibilityClass: 'bg-teal-950/70 border-teal-500/40 text-teal-200',
    icon: <NotePencil weight="duotone" className="w-3.5 h-3.5" />,
  },
  kudos: {
    label: 'Bravo Zulu',
    visibilityBadge: 'Public (Bravo Zulu)',
    visibilityDesc: 'Visible on the member’s public profile once approved.',
    badgeClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
    visibilityClass: 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200',
    icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
  },
};

export const MemberNotesPanel: React.FC<MemberNotesPanelProps> = ({
  memberId,
  memberCallsign,
  onChanged,
}) => {
  const {
    settings,
    userSession,
    addLog,
    refreshPendingKudosCount,
    permissions,
    devPermissionOverrides,
  } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [notes, setNotes] = useState<MemberNoteItem[]>([]);
  const [counts, setCounts] = useState<MemberNotesCounts>(DEFAULT_COUNTS);
  const [subjectPerms, setSubjectPerms] = useState<MemberNotesSubjectPermissions | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | MemberNoteCategory>('all');
  const [statusFilter, setStatusFilter] = useState<AuditStatusFilter>('active');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Composer / Edit modal
  const [composerOpen, setComposerOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<MemberNoteItem | null>(null);
  const [formCategory, setFormCategory] = useState<MemberNoteCategory>('instructor');
  const [formTitle, setFormTitle] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formPinned, setFormPinned] = useState(false);
  const [useEvalTemplate, setUseEvalTemplate] = useState(true);
  const [evalQualifications, setEvalQualifications] = useState<
    import('../../types').QualificationCourse[]
  >([]);
  const [defaultEvalTemplate, setDefaultEvalTemplate] = useState<EvaluationTemplateMetric[]>([]);

  useEffect(() => {
    if (!composerOpen || formCategory !== 'instructor' || evalQualifications.length > 0) {
      return;
    }
    fetchQualificationsFull(baseUrl, userSession?.accessToken)
      .then((res) => {
        setEvalQualifications(res.qualifications || []);
        setDefaultEvalTemplate(res.default_evaluation_template || []);
      })
      .catch(() => {});
  }, [composerOpen, formCategory, evalQualifications.length, baseUrl, userSession?.accessToken]);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Approve (with optional edit) modal
  const [approveTarget, setApproveTarget] = useState<MemberNoteItem | null>(null);
  const [approveTitle, setApproveTitle] = useState('');
  const [approveBody, setApproveBody] = useState('');
  const [approvePinned, setApprovePinned] = useState(false);
  const [approveXpBonus, setApproveXpBonus] = useState('1000');
  const [mentionableStaff, setMentionableStaff] = useState<MentionableStaffItem[]>([]);

  useEffect(() => {
    fetchMentionableStaff(baseUrl, userSession?.accessToken)
      .then(setMentionableStaff)
      .catch(() => {});
  }, [baseUrl, userSession?.accessToken]);

  // Reject / Veto / Delete modals
  const [rejectTarget, setRejectTarget] = useState<MemberNoteItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [vetoTarget, setVetoTarget] = useState<MemberNoteItem | null>(null);
  const [vetoReason, setVetoReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MemberNoteItem | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<MemberNoteItem | null>(null);
  const [busyNoteId, setBusyNoteId] = useState<number | null>(null);

  const loadNotes = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchMemberNotes(
        baseUrl,
        memberId,
        {
          category: categoryFilter,
          status: statusFilter,
          pinned_only: pinnedOnly,
          include_deleted: permissions.is_super_admin && (statusFilter === 'deleted' || statusFilter === 'audit'),
          search: searchQuery,
        },
        userSession?.accessToken
      );
      setNotes(res.notes || []);
      setCounts(res.counts || DEFAULT_COUNTS);
      setSubjectPerms(res.subject_permissions || null);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to load member notes.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, categoryFilter, memberId, pinnedOnly, searchQuery, statusFilter, userSession?.accessToken]);

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const isDevOverrideActive = Boolean(import.meta.env.DEV && devPermissionOverrides.enabled);

  const effectiveSubjectPerms = useMemo<MemberNotesSubjectPermissions | null>(() => {
    if (!subjectPerms) {
      if (!isDevOverrideActive) return null;
      const mn = permissions.crud.member_notes;
      if (!mn) return null;
      const cats: MemberNoteCategory[] = [];
      if (mn.can_create_admin_note) cats.push('administrative');
      if (mn.can_create_leadership_note) cats.push('leadership');
      if (mn.can_create_instructor_note) {
        cats.push('instructor');
        cats.push('instructor_note');
      }
      if (mn.can_nominate_kudos) cats.push('kudos');
      return {
        ...mn,
        is_self: false,
        can_view_staff_notes:
          mn.can_view_admin_notes || mn.can_view_leadership_notes || mn.can_view_instructor_notes,
        allowed_categories: cats,
      };
    }

    if (!isDevOverrideActive || !permissions.crud.member_notes) {
      return subjectPerms;
    }

    if (subjectPerms.is_self) {
      return subjectPerms;
    }

    const mn = permissions.crud.member_notes;
    const cats: MemberNoteCategory[] = [];
    if (mn.can_create_admin_note) cats.push('administrative');
    if (mn.can_create_leadership_note) cats.push('leadership');
    if (mn.can_create_instructor_note) {
      cats.push('instructor');
      cats.push('instructor_note');
    }
    if (mn.can_nominate_kudos) cats.push('kudos');

    return {
      ...subjectPerms,
      ...mn,
      is_self: false,
      can_view_staff_notes:
        mn.can_view_admin_notes || mn.can_view_leadership_notes || mn.can_view_instructor_notes,
      allowed_categories: cats,
    };
  }, [isDevOverrideActive, permissions.crud.member_notes, subjectPerms]);

  const allowedCategories = useMemo<MemberNoteCategory[]>(() => {
    return effectiveSubjectPerms?.allowed_categories || [];
  }, [effectiveSubjectPerms]);

  const canViewAudit = Boolean(effectiveSubjectPerms?.can_view_audit);

  useEffect(() => {
    if (!effectiveSubjectPerms) return;
    if (
      (categoryFilter === 'administrative' && !effectiveSubjectPerms.can_view_admin_notes) ||
      (categoryFilter === 'leadership' && !effectiveSubjectPerms.can_view_leadership_notes) ||
      ((categoryFilter === 'instructor' || categoryFilter === 'instructor_note') &&
        !effectiveSubjectPerms.can_view_instructor_notes)
    ) {
      setCategoryFilter('all');
    }
    if (!effectiveSubjectPerms.can_view_audit && statusFilter !== 'active') {
      setStatusFilter('active');
    }
  }, [categoryFilter, effectiveSubjectPerms, statusFilter]);

  const visibleCategoryPills = useMemo(() => {
    const pills: Array<{ id: 'all' | MemberNoteCategory; label: string; count: number }> = [
      { id: 'all', label: 'All Visible', count: counts.all },
    ];
    if (effectiveSubjectPerms?.can_view_admin_notes) {
      pills.push({ id: 'administrative', label: 'Admin', count: counts.administrative });
    }
    if (effectiveSubjectPerms?.can_view_leadership_notes) {
      pills.push({ id: 'leadership', label: 'Leadership', count: counts.leadership });
    }
    if (effectiveSubjectPerms?.can_view_instructor_notes) {
      pills.push({ id: 'instructor', label: 'Instructor Eval', count: counts.instructor });
      pills.push({
        id: 'instructor_note',
        label: 'Instructor Notes',
        count: counts.instructor_note,
      });
    } else if (effectiveSubjectPerms?.is_self) {
      pills.push({ id: 'instructor', label: 'Evaluation Reports', count: counts.instructor });
    }
    pills.push({ id: 'kudos', label: 'Bravo Zulu', count: counts.kudos });
    return pills;
  }, [counts, effectiveSubjectPerms]);

  const displayedNotes = useMemo(() => {
    if (!isDevOverrideActive || !effectiveSubjectPerms) {
      return notes;
    }
    return notes.filter((note) => {
      if (note.visibility === 'private_admin' && !effectiveSubjectPerms.can_view_admin_notes) {
        return false;
      }
      if (
        note.visibility === 'private_leadership' &&
        !effectiveSubjectPerms.can_view_leadership_notes
      ) {
        return false;
      }
      if (
        note.visibility === 'private_instructor' &&
        !effectiveSubjectPerms.can_view_instructor_notes
      ) {
        return false;
      }
      if (
        !effectiveSubjectPerms.can_view_audit &&
        (note.is_deleted || note.status !== 'approved')
      ) {
        return false;
      }
      return true;
    });
  }, [effectiveSubjectPerms, isDevOverrideActive, notes]);

  const editableCategories = useMemo<MemberNoteCategory[]>(() => {
    if (!editingNote) return allowedCategories;
    if (editingNote.category === 'kudos') return [];
    const privateCats = allowedCategories.filter((cat) => cat !== 'kudos');
    return privateCats.includes(editingNote.category)
      ? privateCats
      : [editingNote.category, ...privateCats];
  }, [allowedCategories, editingNote]);

  const openCreateModal = () => {
    const defaultCat =
      allowedCategories.find((c) => c === 'instructor') ||
      allowedCategories.find((c) => c === 'leadership') ||
      allowedCategories.find((c) => c === 'administrative') ||
      allowedCategories[0] ||
      'kudos';
    setEditingNote(null);
    setFormCategory(defaultCat);
    setFormTitle('');
    setFormBody('');
    setFormPinned(false);
    setFormError(null);
    setComposerOpen(true);
  };

  const openEditModal = (note: MemberNoteItem) => {
    setEditingNote(note);
    setFormCategory(note.category);
    setFormTitle(note.title || '');
    setFormBody(note.body || '');
    setFormPinned(Boolean(note.is_pinned));
    setUseEvalTemplate(
      note.category === 'instructor' && Boolean(parseEvaluationMarkdown(note.body || ''))
    );
    setFormError(null);
    setComposerOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSavingForm) return;
    if (formBody.trim().length < 3) {
      setFormError('Note content must be at least 3 characters.');
      return;
    }

    setIsSavingForm(true);
    setFormError(null);

    try {
      if (editingNote) {
        await updateMemberNote(
          baseUrl,
          editingNote.id,
          {
            category: formCategory !== editingNote.category ? formCategory : undefined,
            title: formTitle.trim() || null,
            body: formBody.trim(),
            is_pinned: formPinned,
          },
          userSession?.accessToken
        );
        setFeedbackMessage('Note updated.');
        addLog('info', 'PORTAL', `Updated ${formCategory} note #${editingNote.id} for ${memberCallsign}.`);
      } else {
        const res = await createMemberNote(
          baseUrl,
          memberId,
          {
            category: formCategory,
            title: formTitle.trim() || null,
            body: formBody.trim(),
            is_pinned: formPinned,
          },
          userSession?.accessToken
        );
        setFeedbackMessage(res.message || 'Note saved.');
        addLog('info', 'PORTAL', `Added ${formCategory} note for ${memberCallsign}.`);
      }
      setComposerOpen(false);
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleTogglePin = async (note: MemberNoteItem) => {
    setBusyNoteId(note.id);
    setErrorMessage(null);
    try {
      await toggleMemberNotePin(baseUrl, note.id, !note.is_pinned, userSession?.accessToken);
      setFeedbackMessage(note.is_pinned ? 'Note unpinned.' : 'Note pinned.');
      await loadNotes();
      await onChanged?.();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update pin state.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleApproveConfirm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!approveTarget) return;
    setBusyNoteId(approveTarget.id);
    setErrorMessage(null);
    try {
      await approveMemberNote(
        baseUrl,
        approveTarget.id,
        {
          title: approveTitle.trim() || null,
          body: approveBody.trim(),
          is_pinned: approvePinned,
          xp_bonus: Math.max(0, Math.floor(Number(approveXpBonus) || 0)),
        },
        userSession?.accessToken
      );
      setApproveTarget(null);
      setFeedbackMessage('Bravo Zulu nomination approved and published.');
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to approve note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleRejectConfirm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setBusyNoteId(rejectTarget.id);
    setErrorMessage(null);
    try {
      await rejectMemberNote(baseUrl, rejectTarget.id, rejectReason.trim() || null, userSession?.accessToken);
      setRejectTarget(null);
      setRejectReason('');
      setFeedbackMessage('Nomination rejected.');
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to reject nomination.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleVetoConfirm = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!vetoTarget) return;
    setBusyNoteId(vetoTarget.id);
    setErrorMessage(null);
    try {
      await vetoMemberNote(baseUrl, vetoTarget.id, vetoReason.trim() || null, userSession?.accessToken);
      setVetoTarget(null);
      setVetoReason('');
      setFeedbackMessage('Note vetoed and hidden from public, member, and non-Council staff views.');
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to veto note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleRestore = async (note: MemberNoteItem) => {
    setBusyNoteId(note.id);
    setErrorMessage(null);
    try {
      await restoreMemberNote(baseUrl, note.id, userSession?.accessToken);
      setFeedbackMessage('Note restored to approved active status.');
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to restore note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleConfirmPurge = async () => {
    if (!purgeTarget) return;
    setBusyNoteId(purgeTarget.id);
    setErrorMessage(null);
    try {
      await purgeMemberNote(baseUrl, purgeTarget.id, userSession?.accessToken);
      setFeedbackMessage('Note permanently purged.');
      setPurgeTarget(null);
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to purge note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusyNoteId(deleteTarget.id);
    setErrorMessage(null);
    try {
      await deleteMemberNote(baseUrl, deleteTarget.id, userSession?.accessToken);
      setDeleteTarget(null);
      setFeedbackMessage('Note moved to Council audit log (soft-deleted).');
      await loadNotes();
      await onChanged?.();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to delete note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Add Action */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <NotePencil weight="duotone" className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                Staff Notes &amp; Instructor Evaluations — {memberCallsign}
              </h3>
              <p className="text-xs text-stone-400">
                Privacy-isolated by role clearance. Subjects can view approved Evaluation Reports and Bravo Zulus in their Dossier, while private staff notes, comments, pending nominations, and vetoed entries remain hidden.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadNotes()}
              disabled={isLoading}
              className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {allowedCategories.length > 0 && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
              >
                <Plus weight="bold" className="w-3.5 h-3.5" />
                <span>Add Note / Evaluation</span>
              </button>
            )}
          </div>
        </div>

        {/* Category & Audit Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {visibleCategoryPills.map((pill) => {
              const active = categoryFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setCategoryFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                      : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                      active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setPinnedOnly((p) => !p)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer border ${
                pinnedOnly
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold'
                  : 'bg-stone-950/70 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              <PushPin weight={pinnedOnly ? 'fill' : 'regular'} className="w-3.5 h-3.5" />
              <span>Pinned ({counts.pinned})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canViewAudit && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AuditStatusFilter)}
                aria-label="Council audit status filter"
                className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-200"
              >
                <option value="active">Active Approved</option>
                <option value="pending_review">
                  Pending Review ({counts.pending_review})
                </option>
                <option value="hidden">Vetoed / Hidden ({counts.hidden})</option>
                <option value="rejected">Rejected ({counts.rejected})</option>
                {permissions.is_super_admin && (
                  <option value="deleted">Soft-Deleted ({counts.deleted})</option>
                )}
                <option value="audit">All Audit History</option>
              </select>
            )}

            <div className="relative w-full sm:w-60">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes..."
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

        {/* Notes List */}
        {isLoading ? (
          <div className="py-10 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
            <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
            <span>Loading member notes...</span>
          </div>
        ) : displayedNotes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-8 text-center space-y-1.5">
            <div className="text-sm font-display font-semibold text-stone-200">
              No matching notes found
            </div>
            <div className="text-xs text-stone-500">
              Adjust your category, audit filter, or search query, or add a new note above.
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedNotes.map((note) => {
              const meta = CATEGORY_META[note.category];
              const isBusy = busyNoteId === note.id;
              const isVetoed = note.status === 'hidden';
              const isRejected = note.status === 'rejected';
              const isPending = note.status === 'pending_review';
              const showApprove =
                note.can_approve && Boolean(effectiveSubjectPerms?.can_review_kudos_queue);
              const showReject =
                note.can_reject && Boolean(effectiveSubjectPerms?.can_review_kudos_queue);
              const showVeto = note.can_veto && Boolean(effectiveSubjectPerms?.can_veto);
              const showRestore = note.can_restore && Boolean(effectiveSubjectPerms?.can_restore);

              return (
                <div
                  key={note.id}
                  className={`rounded-xl border p-4 space-y-3 transition-colors ${
                    note.is_deleted || isVetoed || isRejected
                      ? 'bg-stone-950/55 border-rose-900/50 opacity-90'
                      : note.is_pinned
                        ? 'bg-gradient-to-br from-amber-950/25 via-stone-950/90 to-stone-950 border-amber-500/40'
                        : 'bg-stone-950/80 border-stone-800/90'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wider ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${meta.visibilityClass}`}
                      >
                        <span>{meta.visibilityBadge}</span>
                      </span>

                      {note.is_pinned && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                          <PushPin weight="fill" className="w-3 h-3" />
                          <span>Pinned</span>
                        </span>
                      )}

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

                      {isPending && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                          Pending Review
                        </span>
                      )}

                      {isVetoed && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
                          Vetoed / Hidden
                        </span>
                      )}

                      {isRejected && (
                        <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-bold uppercase tracking-wider">
                          Rejected
                        </span>
                      )}

                      {note.is_deleted && (
                        <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-bold uppercase tracking-wider">
                          Soft-Deleted
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {note.can_pin && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTogglePin(note)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                            note.is_pinned
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-200 hover:bg-amber-500/30'
                              : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-amber-300'
                          }`}
                          title={note.is_pinned ? 'Unpin note' : 'Pin note'}
                        >
                          <PushPin weight={note.is_pinned ? 'fill' : 'regular'} className="w-3 h-3" />
                          <span>{note.is_pinned ? 'Unpin' : 'Pin'}</span>
                        </button>
                      )}

                      {note.can_edit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditModal(note)}
                          className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <PencilSimple className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}

                      {showApprove && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setApproveTarget(note);
                            setApproveTitle(note.title || '');
                            setApproveBody(note.body || '');
                            setApprovePinned(Boolean(note.is_pinned));
                            setApproveXpBonus('1000');
                          }}
                          className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle className="w-3 h-3" />
                          <span>Approve</span>
                        </button>
                      )}

                      {showReject && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectTarget(note);
                            setRejectReason('');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Reject</span>
                        </button>
                      )}

                      {showVeto && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setVetoTarget(note);
                            setVetoReason('');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-950/60 hover:bg-rose-900/60 border border-rose-500/40 text-rose-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <EyeSlash className="w-3 h-3" />
                          <span>Veto / Hide</span>
                        </button>
                      )}

                      {showRestore && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleRestore(note)}
                          className="px-2 py-1 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ArrowCounterClockwise className="w-3 h-3" />
                          <span>Restore</span>
                        </button>
                      )}

                      {note.is_deleted && permissions.is_super_admin && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setPurgeTarget(note)}
                          className="px-2 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/50 text-rose-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Permanently delete this note (Super Admin only)"
                        >
                          <Trash className="w-3 h-3" />
                          <span>Purge</span>
                        </button>
                      )}

                      {note.can_delete && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setDeleteTarget(note)}
                          className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-rose-950/60 border border-stone-700 hover:border-rose-500/40 text-stone-400 hover:text-rose-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Soft-delete note"
                        >
                          <Trash className="w-3 h-3" />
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

                  {note.category !== 'kudos' && (
                    <MemberNoteCommentsSection
                      noteId={note.id}
                      comments={note.comments || []}
                      canComment={Boolean(note.can_comment)}
                      mentionableStaff={mentionableStaff}
                      baseUrl={baseUrl}
                      token={userSession?.accessToken}
                      onChanged={loadNotes}
                    />
                  )}

                  {note.veto_reason && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-2 text-xs text-rose-200">
                      <span className="font-semibold">Council Veto Reason:</span> {note.veto_reason}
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

                  <div className="pt-2 border-t border-stone-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400">
                    <div className="flex items-center gap-2">
                      <AvatarImage
                        src={note.author?.avatar_url}
                        alt={note.author?.callsign || 'Author'}
                        className="w-5 h-5 rounded-full object-cover border border-stone-700"
                        fallback={
                          <span className="w-5 h-5 rounded-full bg-stone-900 border border-stone-700 inline-block" />
                        }
                      />
                      <span>
                        Authored by{' '}
                        <strong className="text-stone-200">
                          {note.author?.callsign || note.author?.name || 'Staff'}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-stone-500">
                      {note.created_at && <span>{formatShortDate(note.created_at)}</span>}
                      {note.edited_at && (
                        <span className="text-amber-400/80">
                          Edited {formatShortDate(note.edited_at)}
                          {note.editor && note.editor.id !== note.author_id
                            ? ` by ${note.editor.callsign}`
                            : ''}
                        </span>
                      )}
                      {note.notified_at && (
                        <span className="text-emerald-400/80">
                          Notified {formatShortDate(note.notified_at)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Note Modal */}
      <FloatingModalWindow
        isOpen={composerOpen}
        onClose={() => !isSavingForm && setComposerOpen(false)}
        closeDisabled={isSavingForm}
        title={editingNote ? `Edit Note — ${memberCallsign}` : `New Note — ${memberCallsign}`}
        subtitle="Role-scoped personnel evaluation or commendation"
        icon={<NotePencil weight="duotone" className="w-5 h-5 text-amber-400" />}
        defaultWidth={820}
        defaultHeight={760}
        minWidth={520}
        minHeight={440}
        onSubmit={handleSaveForm}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          {formError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200 flex items-center gap-2">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {(!editingNote || editableCategories.length > 1) && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                Category &amp; Visibility
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as MemberNoteCategory)}
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-sm text-stone-100"
              >
                {editableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label} — {CATEGORY_META[cat].visibilityBadge}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div
            className={`rounded-xl border p-3 text-xs flex items-start gap-2.5 ${CATEGORY_META[formCategory].visibilityClass}`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">{CATEGORY_META[formCategory].visibilityBadge}</div>
              <p className="opacity-90 mt-0.5">{CATEGORY_META[formCategory].visibilityDesc}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
              Headline <span className="text-stone-500 font-normal normal-case">(Optional)</span>
            </label>
            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              maxLength={160}
              placeholder="Short summary..."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-sm text-stone-100 placeholder:text-stone-600"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                Note Content <span className="text-rose-400">*</span>
              </label>
              <div className="flex items-center gap-3">
                {formCategory === 'instructor' && (
                  <button
                    type="button"
                    onClick={() => setUseEvalTemplate((v) => !v)}
                    className="text-[11px] font-semibold text-sky-400 hover:text-sky-200 underline cursor-pointer"
                  >
                    {useEvalTemplate ? 'Switch to Freeform Markdown' : 'Use Evaluation Template'}
                  </button>
                )}
                <span className="text-[11px] font-mono text-stone-500">{formBody.length}/16000</span>
              </div>
            </div>
            {formCategory === 'instructor' && useEvalTemplate ? (
              <EvaluationFormBuilder
                key={editingNote ? `edit-${editingNote.id}` : 'new-eval'}
                qualifications={evalQualifications}
                defaultTemplate={defaultEvalTemplate}
                initialMarkdown={editingNote ? editingNote.body : undefined}
                studentCallsign={memberCallsign}
                onChangeMarkdown={setFormBody}
                onChangeSuggestedTitle={(suggested) => {
                  if (!formTitle.trim()) setFormTitle(suggested);
                }}
              />
            ) : (
              <MarkdownEditor
                value={formBody}
                onChange={setFormBody}
                placeholder="Enter evaluation, leadership note, or commendation..."
                minHeightClass="min-h-[220px]"
                maxLength={16000}
                disabled={isSavingForm}
                required
                compactPreview
              />
            )}
          </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-950/70 border border-stone-800 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={formPinned}
              onChange={(e) => setFormPinned(e.target.checked)}
              className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500"
            />
            <PushPin className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-stone-200 font-medium">Pin this note at the top</span>
          </label>
        </div>

        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setComposerOpen(false)}
            disabled={isSavingForm}
            className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSavingForm || formBody.trim().length < 3}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSavingForm ? (
              <CircleNotch className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle weight="bold" className="w-4 h-4" />
            )}
            <span>{editingNote ? 'Save Changes' : 'Save Note'}</span>
          </button>
        </div>
      </FloatingModalWindow>

      {/* Approve with Optional Edit / Pin Modal */}
      <FloatingModalWindow
        isOpen={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        closeDisabled={busyNoteId !== null}
        title="Review & Approve Bravo Zulu"
        subtitle="Optional edits before publishing to the member's public record"
        icon={<CheckCircle weight="duotone" className="w-5 h-5 text-emerald-400" />}
        defaultWidth={760}
        defaultHeight={680}
        minWidth={500}
        minHeight={420}
        onSubmit={handleApproveConfirm}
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
              disabled={busyNoteId !== null}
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
            onClick={() => setApproveTarget(null)}
            className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busyNoteId !== null || approveBody.trim().length < 3}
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
        closeDisabled={busyNoteId !== null}
        title="Reject Bravo Zulu Nomination"
        subtitle="Rejected nominations remain hidden from public and subject records."
        icon={<XCircle weight="duotone" className="w-5 h-5 text-rose-400" />}
        defaultWidth={540}
        defaultHeight={380}
        minWidth={400}
        minHeight={280}
        onSubmit={handleRejectConfirm}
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
            disabled={busyNoteId !== null}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold cursor-pointer disabled:opacity-50"
          >
            Reject Nomination
          </button>
        </div>
      </FloatingModalWindow>

      {/* Veto / Hide Modal */}
      <FloatingModalWindow
        isOpen={Boolean(vetoTarget)}
        onClose={() => setVetoTarget(null)}
        closeDisabled={busyNoteId !== null}
        title="Council Veto / Hide Note"
        subtitle="Immediately hides this note from public view, the subject member, leadership, and instructors. Recoverable in Council audit."
        icon={<EyeSlash weight="duotone" className="w-5 h-5 text-rose-400" />}
        defaultWidth={540}
        defaultHeight={380}
        minWidth={400}
        minHeight={280}
        onSubmit={handleVetoConfirm}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
              Veto Reason (Optional, Council audit only)
            </label>
            <textarea
              value={vetoReason}
              onChange={(e) => setVetoReason(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Reason for hiding/vetoing this note..."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-rose-500/60 focus:outline-none text-sm text-stone-100"
            />
          </div>
        </div>
        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setVetoTarget(null)}
            className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busyNoteId !== null}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold cursor-pointer disabled:opacity-50"
          >
            Confirm Veto / Hide
          </button>
        </div>
      </FloatingModalWindow>

      {/* Soft Delete Confirmation Modal */}
      <FloatingModalWindow
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        closeDisabled={busyNoteId !== null}
        title="Soft-Delete Member Note"
        subtitle="Soft-deleted notes are hidden from active views and retained in Council audit history."
        icon={<Trash weight="duotone" className="w-5 h-5 text-rose-400" />}
        defaultWidth={480}
        defaultHeight={280}
        minWidth={380}
        minHeight={220}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          <p className="text-xs text-stone-300 leading-relaxed">
            Are you sure you want to soft-delete this {deleteTarget?.category_label || 'note'}? Council can restore it later from the audit filter if needed.
          </p>
        </div>
        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="px-4 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busyNoteId !== null}
            onClick={() => void handleDeleteConfirm()}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-display font-bold cursor-pointer disabled:opacity-50"
          >
            Delete Note
          </button>
        </div>
      </FloatingModalWindow>

      {/* Permanent Purge Confirm Modal (Super Admin Only) */}
      <FloatingModalWindow
        isOpen={Boolean(purgeTarget)}
        onClose={() => {
          if (busyNoteId === null) setPurgeTarget(null);
        }}
        title="Permanently Purge Note"
        subtitle="This cannot be undone"
        icon={<Trash weight="duotone" className="w-5 h-5 text-rose-400" />}
        defaultWidth={440}
        defaultHeight={230}
        minWidth={360}
        minHeight={200}
      >
        <div className="flex-1 p-5 space-y-3">
          <p className="text-xs text-stone-300 leading-relaxed">
            Permanently purge this{' '}
            <span className="font-semibold text-stone-100">
              {purgeTarget?.category_label || 'note'}
            </span>{' '}
            from the database? This action <strong className="text-rose-300">cannot</strong> be
            undone.
          </p>
        </div>
        <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busyNoteId !== null}
            onClick={() => setPurgeTarget(null)}
            className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busyNoteId !== null}
            onClick={() => void handleConfirmPurge()}
            className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {busyNoteId !== null ? (
              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash className="w-3.5 h-3.5" />
            )}
            <span>Purge Permanently</span>
          </button>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
