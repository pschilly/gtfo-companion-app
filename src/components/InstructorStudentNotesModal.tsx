import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  GraduationCap,
  Lock,
  NotePencil,
  PaperPlaneRight,
  PencilSimple,
  PushPin,
  ShieldCheck,
  ShieldStar,
  Sparkle,
  Trash,
  User,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from './AvatarImage';
import { EvaluationFormBuilder, parseEvaluationMarkdown } from './EvaluationFormBuilder';
import { FloatingModalWindow } from './FloatingModalWindow';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownViewer } from './MarkdownViewer';
import { MemberNoteCommentsSection } from './MemberNoteCommentsSection';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  createMemberNote,
  deleteMemberNote,
  fetchMemberNotes,
  fetchMentionableStaff,
  MentionableStaffItem,
  toggleMemberNotePin,
  updateMemberNote,
} from '../services/memberNotesService';
import {
  EvaluationTemplateMetric,
  fetchQualificationsFull,
} from '../services/qualificationService';
import {
  MemberNoteCategory,
  MemberNoteItem,
  MemberNotesCounts,
  MemberNotesSubjectPermissions,
  QualificationCourse,
} from '../types';
import { formatShortDate } from '../utils/formatters';

export interface InstructorStudentNotesTarget {
  id: number;
  callsign: string;
  avatar_url?: string | null;
}

export interface InstructorStudentNotesModalProps {
  isOpen: boolean;
  student: InstructorStudentNotesTarget | null;
  onClose: () => void;
  onOpenProfile: (memberId: number) => void;
  onNotesCountChanged?: (memberId: number, instructorNotesCount: number) => void;
}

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
    shortLabel: string;
    visibilityBadge: string;
    visibilityDesc: string;
    badgeClass: string;
    activeButtonClass: string;
    icon: React.ReactNode;
  }
> = {
  instructor_note: {
    label: 'Instructor Note',
    shortLabel: 'Instructor Note',
    visibilityBadge: 'Private (Instructor)',
    visibilityDesc:
      'Visible to Instructors, Squadron Leadership & Council. Never visible to the student.',
    badgeClass: 'bg-teal-500/15 border-teal-500/35 text-teal-300',
    activeButtonClass: 'bg-teal-500/20 border-teal-400/60 text-teal-200',
    icon: <NotePencil weight="duotone" className="w-3.5 h-3.5" />,
  },
  instructor: {
    label: 'Instructor Evaluation',
    shortLabel: 'Instructor Eval',
    visibilityBadge: 'Staff & Subject',
    visibilityDesc:
      'Visible to all Staff (Specialists, Instructors, Leadership & Council) and the student in their Dossier.',
    badgeClass: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
    activeButtonClass: 'bg-sky-500/20 border-sky-400/60 text-sky-200',
    icon: <GraduationCap weight="duotone" className="w-3.5 h-3.5" />,
  },
  leadership: {
    label: 'Leadership',
    shortLabel: 'Leadership',
    visibilityBadge: 'Private (Leadership)',
    visibilityDesc:
      'Visible to Squadron Leadership & Council. Never visible to the student.',
    badgeClass: 'bg-violet-500/15 border-violet-500/35 text-violet-300',
    activeButtonClass: 'bg-violet-500/20 border-violet-400/60 text-violet-200',
    icon: <ShieldStar weight="duotone" className="w-3.5 h-3.5" />,
  },
  administrative: {
    label: 'Administrative',
    shortLabel: 'Admin',
    visibilityBadge: 'Private (Admin Only)',
    visibilityDesc: 'Visible only to Council & Admins. Never visible to the student.',
    badgeClass: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
    activeButtonClass: 'bg-rose-500/20 border-rose-400/60 text-rose-200',
    icon: <Lock weight="duotone" className="w-3.5 h-3.5" />,
  },
  kudos: {
    label: 'Bravo Zulu',
    shortLabel: 'Bravo Zulu',
    visibilityBadge: 'Public (Bravo Zulu)',
    visibilityDesc: 'Visible on the member’s public profile once approved.',
    badgeClass: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
    activeButtonClass: 'bg-amber-500/20 border-amber-400/60 text-amber-200',
    icon: <Sparkle weight="fill" className="w-3.5 h-3.5" />,
  },
};

export const InstructorStudentNotesModal: React.FC<InstructorStudentNotesModalProps> = ({
  isOpen,
  student,
  onClose,
  onOpenProfile,
  onNotesCountChanged,
}) => {
  const { settings, userSession, addLog, refreshPendingKudosCount } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [notes, setNotes] = useState<MemberNoteItem[]>([]);
  const [counts, setCounts] = useState<MemberNotesCounts>(DEFAULT_COUNTS);
  const [subjectPerms, setSubjectPerms] = useState<MemberNotesSubjectPermissions | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemberNoteCategory>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const [formCategory, setFormCategory] = useState<MemberNoteCategory>('instructor_note');
  const [formTitle, setFormTitle] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formPinned, setFormPinned] = useState(false);
  const [useEvalTemplate, setUseEvalTemplate] = useState(true);
  const [evalQualifications, setEvalQualifications] = useState<QualificationCourse[]>([]);
  const [defaultEvalTemplate, setDefaultEvalTemplate] = useState<EvaluationTemplateMetric[]>([]);
  const [mentionableStaff, setMentionableStaff] = useState<MentionableStaffItem[]>([]);

  useEffect(() => {
    if (!isOpen || mentionableStaff.length > 0) return;
    fetchMentionableStaff(baseUrl, userSession?.accessToken)
      .then(setMentionableStaff)
      .catch(() => {});
  }, [isOpen, mentionableStaff.length, baseUrl, userSession?.accessToken]);

  useEffect(() => {
    if (!isOpen || formCategory !== 'instructor' || evalQualifications.length > 0) return;
    fetchQualificationsFull(baseUrl, userSession?.accessToken)
      .then((res) => {
        setEvalQualifications(res.qualifications || []);
        setDefaultEvalTemplate(res.default_evaluation_template || []);
      })
      .catch(() => {});
  }, [isOpen, formCategory, evalQualifications.length, baseUrl, userSession?.accessToken]);
  const [isPosting, setIsPosting] = useState(false);
  const [busyNoteId, setBusyNoteId] = useState<number | null>(null);

  // Inline note editing state
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [editCategory, setEditCategory] = useState<MemberNoteCategory>('instructor_note');
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editPinned, setEditPinned] = useState(false);
  const [editUseEvalTemplate, setEditUseEvalTemplate] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    if (!isOpen || editingNoteId === null || editCategory !== 'instructor' || evalQualifications.length > 0) {
      return;
    }
    fetchQualificationsFull(baseUrl, userSession?.accessToken)
      .then((res) => {
        setEvalQualifications(res.qualifications || []);
        setDefaultEvalTemplate(res.default_evaluation_template || []);
      })
      .catch(() => {});
  }, [isOpen, editingNoteId, editCategory, evalQualifications.length, baseUrl, userSession?.accessToken]);

  const studentId = student?.id ?? null;

  const loadNotes = useCallback(async () => {
    if (!isOpen || !studentId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchMemberNotes(
        baseUrl,
        studentId,
        {
          category: categoryFilter,
          status: 'active',
        },
        userSession?.accessToken
      );
      const nextCounts = res.counts || DEFAULT_COUNTS;
      setNotes(res.notes || []);
      setCounts(nextCounts);
      setSubjectPerms(res.subject_permissions || null);
      onNotesCountChanged?.(
        studentId,
        (nextCounts.instructor || 0) + (nextCounts.instructor_note || 0)
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load student notes.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, categoryFilter, isOpen, onNotesCountChanged, studentId, userSession?.accessToken]);

  useEffect(() => {
    if (!isOpen || !studentId) return;
    setCategoryFilter('all');
    setFormTitle('');
    setFormBody('');
    setFormPinned(false);
    setEditingNoteId(null);
    setFeedbackMsg(null);
    setErrorMsg(null);
  }, [isOpen, studentId]);

  useEffect(() => {
    if (isOpen && studentId) {
      void loadNotes();
    }
  }, [isOpen, loadNotes, studentId]);

  const allowedCategories = useMemo<MemberNoteCategory[]>(() => {
    const raw = subjectPerms?.allowed_categories || [];
    const preferredOrder: MemberNoteCategory[] = [
      'instructor_note',
      'instructor',
      'leadership',
      'administrative',
      'kudos',
    ];
    return preferredOrder.filter((cat) => raw.includes(cat));
  }, [subjectPerms?.allowed_categories]);

  useEffect(() => {
    if (allowedCategories.length === 0) return;
    if (!allowedCategories.includes(formCategory)) {
      const nextDefault =
        allowedCategories.find((c) => c === 'instructor_note') ||
        allowedCategories.find((c) => c === 'instructor') ||
        allowedCategories[0];
      setFormCategory(nextDefault);
    }
  }, [allowedCategories, formCategory]);

  const visibleFilterPills = useMemo(() => {
    const pills: Array<{ id: 'all' | MemberNoteCategory; label: string; count: number }> = [
      { id: 'all', label: 'All Visible', count: counts.all },
    ];
    if (subjectPerms?.can_view_instructor_notes) {
      pills.push({
        id: 'instructor_note',
        label: 'Instructor Notes',
        count: counts.instructor_note,
      });
      pills.push({
        id: 'instructor',
        label: 'Instructor Eval',
        count: counts.instructor,
      });
    }
    if (subjectPerms?.can_view_leadership_notes) {
      pills.push({ id: 'leadership', label: 'Leadership', count: counts.leadership });
    }
    if (subjectPerms?.can_view_admin_notes) {
      pills.push({ id: 'administrative', label: 'Admin', count: counts.administrative });
    }
    pills.push({ id: 'kudos', label: 'Bravo Zulu', count: counts.kudos });
    return pills;
  }, [counts, subjectPerms]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!student || isPosting) return;

    if (formBody.trim().length < 3) {
      setErrorMsg('Comment content must be at least 3 characters.');
      return;
    }

    setIsPosting(true);
    setErrorMsg(null);
    setFeedbackMsg(null);

    try {
      const res = await createMemberNote(
        baseUrl,
        student.id,
        {
          category: formCategory,
          title: formTitle.trim() || null,
          body: formBody.trim(),
          is_pinned: formPinned,
        },
        userSession?.accessToken
      );

      setFormTitle('');
      setFormBody('');
      setFormPinned(false);
      setFeedbackMsg(res.message || `${CATEGORY_META[formCategory].label} posted.`);
      addLog(
        'info',
        'PORTAL',
        `Posted ${formCategory} note for ${student.callsign} from Instructor Zone.`
      );
      await loadNotes();
      await refreshPendingKudosCount();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setIsPosting(false);
    }
  };

  const handleTogglePin = async (note: MemberNoteItem) => {
    setBusyNoteId(note.id);
    setErrorMsg(null);
    try {
      await toggleMemberNotePin(baseUrl, note.id, !note.is_pinned, userSession?.accessToken);
      setFeedbackMsg(note.is_pinned ? 'Note unpinned.' : 'Note pinned.');
      await loadNotes();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update note pin.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const handleDeleteNote = async (note: MemberNoteItem) => {
    setBusyNoteId(note.id);
    setErrorMsg(null);
    try {
      await deleteMemberNote(baseUrl, note.id, userSession?.accessToken);
      if (editingNoteId === note.id) {
        setEditingNoteId(null);
      }
      setFeedbackMsg('Note deleted.');
      await loadNotes();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete note.');
    } finally {
      setBusyNoteId(null);
    }
  };

  const openEditNote = (note: MemberNoteItem) => {
    setErrorMsg(null);
    setFeedbackMsg(null);
    setEditingNoteId(note.id);
    setEditCategory(note.category);
    setEditTitle(note.title || '');
    setEditBody(note.body || '');
    setEditPinned(Boolean(note.is_pinned));
    setEditUseEvalTemplate(
      note.category === 'instructor' && Boolean(parseEvaluationMarkdown(note.body || ''))
    );
  };

  const cancelEditNote = () => {
    setEditingNoteId(null);
    setEditTitle('');
    setEditBody('');
    setEditPinned(false);
    setEditUseEvalTemplate(false);
  };

  const handleSaveEditNote = async (e: React.FormEvent<HTMLFormElement>, note: MemberNoteItem) => {
    e.preventDefault();
    if (isSavingEdit) return;
    if (editBody.trim().length < 3) {
      setErrorMsg('Note content must be at least 3 characters.');
      return;
    }

    setIsSavingEdit(true);
    setErrorMsg(null);
    try {
      await updateMemberNote(
        baseUrl,
        note.id,
        {
          category: editCategory !== note.category ? editCategory : undefined,
          title: editTitle.trim() || null,
          body: editBody.trim(),
          is_pinned: editPinned,
        },
        userSession?.accessToken
      );
      setEditingNoteId(null);
      setFeedbackMsg('Note updated.');
      addLog(
        'info',
        'PORTAL',
        `Updated ${editCategory} note #${note.id} for ${student?.callsign || 'student'}.`
      );
      await loadNotes();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update note.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen && Boolean(student)}
      onClose={onClose}
      closeDisabled={isPosting || busyNoteId !== null}
      title={student ? `Instructor Comments & Notes — ${student.callsign}` : 'Student Notes'}
      subtitle="Post instructor notes, training evaluations, or view existing comments directly from Instructor Zone."
      icon={<NotePencil weight="duotone" className="w-5 h-5 text-teal-400" />}
      headerActions={
        student ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProfile(student.id);
            }}
            className="h-7 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Open Profile</span>
            <ArrowSquareOut className="w-3.5 h-3.5" />
          </button>
        ) : undefined
      }
      defaultWidth={860}
      defaultHeight={780}
      minWidth={560}
      minHeight={480}
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
        {feedbackMsg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{feedbackMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackMsg(null)}
              className="text-emerald-300/80 hover:text-emerald-200 text-[11px] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Inline Quick Note / Evaluation Composer */}
        {allowedCategories.length > 0 && (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-stone-800 bg-stone-950/75 p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-display font-bold uppercase tracking-wider text-amber-400">
                Post New Note / Evaluation
              </span>
              <span className="text-[11px] text-stone-400 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                <span>{CATEGORY_META[formCategory].visibilityBadge}</span>
              </span>
            </div>

            {/* Category Selector Pills */}
            <div className="flex flex-wrap gap-1.5">
              {allowedCategories.map((cat) => {
                const meta = CATEGORY_META[cat];
                const active = formCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFormCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      active
                        ? meta.activeButtonClass
                        : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {meta.icon}
                    <span>{meta.label}</span>
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] text-stone-400">{CATEGORY_META[formCategory].visibilityDesc}</p>

            <input
              type="text"
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              maxLength={160}
              placeholder="Headline / topic (optional, e.g. Case I Pattern, AAR Practice)..."
              className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500"
            />

            {formCategory === 'instructor' && (
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-sky-300 font-semibold">
                  {useEvalTemplate ? 'Structured Evaluation Form' : 'Freeform Markdown Evaluation'}
                </span>
                <button
                  type="button"
                  onClick={() => setUseEvalTemplate((v) => !v)}
                  className="text-sky-400 hover:text-sky-200 underline cursor-pointer"
                >
                  {useEvalTemplate ? 'Switch to Freeform Markdown' : 'Use Evaluation Template'}
                </button>
              </div>
            )}

            {formCategory === 'instructor' && useEvalTemplate ? (
              <EvaluationFormBuilder
                qualifications={evalQualifications}
                defaultTemplate={defaultEvalTemplate}
                studentCallsign={student?.callsign}
                onChangeMarkdown={setFormBody}
                onChangeSuggestedTitle={(suggested) => {
                  if (!formTitle.trim()) setFormTitle(suggested);
                }}
              />
            ) : (
              <MarkdownEditor
                value={formBody}
                onChange={setFormBody}
                placeholder="Write your instructor note, evaluation debrief, or comment..."
                minHeightClass="min-h-[120px]"
                maxLength={16000}
                disabled={isPosting}
                required
                compactPreview
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formPinned}
                  onChange={(e) => setFormPinned(e.target.checked)}
                  className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500"
                />
                <PushPin className="w-3.5 h-3.5 text-amber-400" />
                <span>Pin note to student&apos;s profile</span>
              </label>

              <button
                type="submit"
                disabled={isPosting || formBody.trim().length < 3}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                {isPosting ? (
                  <CircleNotch className="w-4 h-4 animate-spin" />
                ) : (
                  <PaperPlaneRight weight="bold" className="w-4 h-4" />
                )}
                <span>{isPosting ? 'Posting...' : 'Post Note'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Existing Notes Section */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleFilterPills.map((pill) => {
                const active = categoryFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setCategoryFilter(pill.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-stone-950 shadow'
                        : 'bg-stone-950 border border-stone-800 text-stone-300 hover:text-stone-100'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                        active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-300'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void loadNotes()}
              disabled={isLoading}
              className="h-8 px-2.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {isLoading ? (
            <div className="py-10 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
              <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
              <span>Loading student notes...</span>
            </div>
          ) : notes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/50 p-8 text-center space-y-1">
              <p className="text-sm font-display font-semibold text-stone-200">
                No comments in this category yet
              </p>
              <p className="text-xs text-stone-500">
                Use the form above to post the first instructor note or evaluation for {student?.callsign}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {notes.map((note) => {
                const meta = CATEGORY_META[note.category];
                const isBusy = busyNoteId === note.id;
                const isEditing = editingNoteId === note.id;
                const privateCats = allowedCategories.filter((cat) => cat !== 'kudos');
                const editableCategories =
                  note.category === 'kudos'
                    ? []
                    : privateCats.includes(note.category)
                      ? privateCats
                      : [note.category, ...privateCats];

                return (
                  <div
                    key={note.id}
                    className={`rounded-xl border p-4 space-y-2.5 ${
                      note.is_pinned
                        ? 'bg-gradient-to-br from-amber-950/25 via-stone-950/90 to-stone-950 border-amber-500/40'
                        : 'bg-stone-950/75 border-stone-800'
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
                      </div>

                      <div className="flex items-center gap-1.5">
                        {note.can_pin && (
                          <button
                            type="button"
                            disabled={isBusy || isEditing}
                            onClick={() => void handleTogglePin(note)}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              note.is_pinned
                                ? 'bg-amber-500/20 border-amber-500/40 text-amber-200 hover:bg-amber-500/30'
                                : 'bg-stone-900 border-stone-700 text-stone-300 hover:text-amber-300'
                            }`}
                          >
                            <PushPin weight={note.is_pinned ? 'fill' : 'regular'} className="w-3 h-3" />
                            <span>{note.is_pinned ? 'Unpin' : 'Pin'}</span>
                          </button>
                        )}

                        {note.can_edit && !isEditing && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openEditNote(note)}
                            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Edit note"
                          >
                            <PencilSimple className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}

                        {note.can_delete && (
                          <button
                            type="button"
                            disabled={isBusy || isEditing}
                            onClick={() => void handleDeleteNote(note)}
                            className="px-2 py-1 rounded-lg bg-stone-900 hover:bg-rose-950/60 border border-stone-700 hover:border-rose-500/40 text-stone-400 hover:text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Delete note"
                          >
                            <Trash className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <form
                        onSubmit={(e) => void handleSaveEditNote(e, note)}
                        className="space-y-3 pt-1"
                      >
                        {editableCategories.length > 1 && (
                          <select
                            value={editCategory}
                            onChange={(e) => setEditCategory(e.target.value as MemberNoteCategory)}
                            className="w-full px-3 py-1.5 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                          >
                            {editableCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                {CATEGORY_META[cat].label} — {CATEGORY_META[cat].visibilityBadge}
                              </option>
                            ))}
                          </select>
                        )}

                        <input
                          type="text"
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          maxLength={160}
                          placeholder="Headline / topic (optional)..."
                          className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500"
                        />

                        {editCategory === 'instructor' && (
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-sky-300 font-semibold">
                              {editUseEvalTemplate
                                ? 'Structured Evaluation Form'
                                : 'Freeform Markdown Evaluation'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditUseEvalTemplate((v) => !v)}
                              className="text-sky-400 hover:text-sky-200 underline cursor-pointer"
                            >
                              {editUseEvalTemplate
                                ? 'Switch to Freeform Markdown'
                                : 'Use Evaluation Template'}
                            </button>
                          </div>
                        )}

                        {editCategory === 'instructor' && editUseEvalTemplate ? (
                          <EvaluationFormBuilder
                            key={`modal-edit-${note.id}`}
                            qualifications={evalQualifications}
                            defaultTemplate={defaultEvalTemplate}
                            initialMarkdown={editBody}
                            studentCallsign={student?.callsign}
                            onChangeMarkdown={setEditBody}
                            onChangeSuggestedTitle={(suggested) => {
                              if (!editTitle.trim()) setEditTitle(suggested);
                            }}
                          />
                        ) : (
                          <MarkdownEditor
                            value={editBody}
                            onChange={setEditBody}
                            placeholder="Edit note content..."
                            minHeightClass="min-h-[140px]"
                            maxLength={16000}
                            disabled={isSavingEdit}
                            required
                            compactPreview
                          />
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={editPinned}
                              onChange={(e) => setEditPinned(e.target.checked)}
                              className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500"
                            />
                            <PushPin className="w-3.5 h-3.5 text-amber-400" />
                            <span>Pin note</span>
                          </label>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isSavingEdit}
                              onClick={cancelEditNote}
                              className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Cancel</span>
                            </button>
                            <button
                              type="submit"
                              disabled={isSavingEdit || editBody.trim().length < 3}
                              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                            >
                              {isSavingEdit ? (
                                <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle weight="bold" className="w-3.5 h-3.5" />
                              )}
                              <span>{isSavingEdit ? 'Saving...' : 'Save Changes'}</span>
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <>
                        {note.title && (
                          <h4 className="font-display font-bold text-sm text-stone-100">
                            {note.title}
                          </h4>
                        )}

                        <div className="text-xs text-stone-200 leading-relaxed">
                          <MarkdownViewer content={note.body} />
                        </div>
                      </>
                    )}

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

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-stone-800/70 text-[11px] text-stone-400">
                      <div className="flex items-center gap-2">
                        <AvatarImage
                          src={note.author?.avatar_url}
                          alt={note.author?.callsign || 'Author'}
                          className="w-5 h-5 rounded-full object-cover border border-stone-700"
                          fallback={
                            <div className="w-5 h-5 rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center">
                              <User className="w-3 h-3 text-stone-500" />
                            </div>
                          }
                        />
                        <span className="font-semibold text-stone-300">
                          {note.author?.callsign || 'Staff Member'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-stone-500">
                        {note.created_at && <span>{formatShortDate(note.created_at)}</span>}
                        {note.edited_at && (
                          <span className="text-amber-400/80">
                            Edited {formatShortDate(note.edited_at)}
                            {note.editor && note.editor.id !== note.author_id
                              ? ` by ${note.editor.callsign}`
                              : ''}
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
      </div>
    </FloatingModalWindow>
  );
};
