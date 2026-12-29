import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowsClockwise,
  BookOpen,
  ChatText,
  Check,
  CheckCircle,
  ClockCounterClockwise,
  Copy,
  Eye,
  FloppyDisk,
  Globe,
  LinkBreak,
  MagnifyingGlass,
  PaperPlaneTilt,
  Plus,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { normalizeCompanionBaseUrl } from '../services/flightPlanService';
import {
  archiveLessonPlan,
  createLessonPlan,
  createLessonPlanComment,
  deleteLessonPlan,
  deleteLessonPlanComment,
  discardLessonPlanDraft,
  fetchManageLessonPlan,
  fetchManageLessonPlans,
  LessonPlanAirframeRef,
  LessonPlanCertificateRef,
  LessonPlanComment,
  LessonPlanManageDetail,
  LessonPlanManageSummary,
  LessonPlanPermissions,
  publishLessonPlan,
  requestLessonPlanChanges,
  restoreLessonPlanRevision,
  submitLessonPlanForReview,
  toggleResolveLessonPlanComment,
  unarchiveLessonPlan,
  updateLessonPlan,
  updateLessonPlanPublicLink,
  uploadCompanionMedia,
} from '../services/lessonPlanService';
import { formatShortDate } from '../utils/formatters';
import { MarkdownEditorSelectionAnchor } from './MarkdownEditor';
import { MarkdownViewer } from './MarkdownViewer';

const BlokMarkdownEditor = React.lazy(() =>
  import('./BlokMarkdownEditor').then((mod) => ({ default: mod.BlokMarkdownEditor }))
);

const EDITOR_FALLBACK = (
  <div className="min-h-[200px] rounded-xl border border-stone-800 bg-stone-950/60 flex items-center justify-center text-xs text-stone-400">
    Loading editor...
  </div>
);

type StatusFilter = 'all' | 'pending_review' | 'draft' | 'has_draft' | 'published' | 'archived';

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-stone-800 border-stone-700 text-stone-300',
  pending_review: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
  published: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
  archived: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  pending_review: 'Pending Review',
  published: 'Published',
  archived: 'Archived',
};

export const InstructorLessonPlansTab: React.FC = () => {
  const { settings, userSession } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  const [lessons, setLessons] = useState<LessonPlanManageSummary[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    draft: 0,
    pending_review: 0,
    published: 0,
    has_draft: 0,
    archived: 0,
  });
  const [perms, setPerms] = useState<LessonPlanPermissions | null>(null);
  const [airframeOptions, setAirframeOptions] = useState<LessonPlanAirframeRef[]>([]);
  const [certOptions, setCertOptions] = useState<LessonPlanCertificateRef[]>([]);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Editor state
  const [isCreating, setIsCreating] = useState(false);
  const [activeDetail, setActiveDetail] = useState<LessonPlanManageDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sideTab, setSideTab] = useState<'comments' | 'history' | 'live'>('comments');

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [pages, setPages] = useState<
    Array<{
      id?: number | null;
      title: string;
      content_markdown: string;
      content_json?: Record<string, unknown> | null;
      instructor_notes_markdown: string;
      instructor_notes_json?: Record<string, unknown> | null;
      estimated_duration_minutes: string;
    }>
  >([
    {
      id: null,
      title: 'Overview',
      content_markdown: '',
      content_json: null,
      instructor_notes_markdown: '',
      instructor_notes_json: null,
      estimated_duration_minutes: '',
    },
  ]);
  const [activePageIdx, setActivePageIdx] = useState(0);
  const [duration, setDuration] = useState('');
  const [changeSummary, setChangeSummary] = useState('');
  const [selectedAirframeIds, setSelectedAirframeIds] = useState<number[]>([]);
  const [selectedCertIds, setSelectedCertIds] = useState<number[]>([]);
  const [showNotesEditor, setShowNotesEditor] = useState(false);

  const safePageIdx = Math.min(activePageIdx, Math.max(0, pages.length - 1));
  const currentEditorPage = pages[safePageIdx] || pages[0];

  const updateCurrentPage = (
    patch: Partial<{
      title: string;
      content_markdown: string;
      content_json: Record<string, unknown> | null;
      instructor_notes_markdown: string;
      instructor_notes_json: Record<string, unknown> | null;
      estimated_duration_minutes: string;
    }>
  ) => {
    setPages((prev) =>
      prev.map((p, idx) => (idx === safePageIdx ? { ...p, ...patch } : p))
    );
  };

  const addPage = () => {
    setPages((prev) => {
      const next = [
        ...prev,
        {
          id: null,
          title: `Section ${prev.length + 1}`,
          content_markdown: '',
          instructor_notes_markdown: '',
          estimated_duration_minutes: '',
        },
      ];
      setActivePageIdx(next.length - 1);
      return next;
    });
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setActivePageIdx(target);
  };

  const removePage = (idx: number) => {
    if (pages.length <= 1) return;
    if (!window.confirm(`Delete page "${pages[idx].title}"?`)) return;
    setPages((prev) => prev.filter((_, i) => i !== idx));
    setActivePageIdx((prev) => Math.max(0, Math.min(prev, pages.length - 2)));
  };

  // Comment composer state
  const [commentBody, setCommentBody] = useState('');
  const [pendingAnchor, setPendingAnchor] = useState<
    (MarkdownEditorSelectionAnchor & { field: 'content' | 'instructor_notes' }) | null
  >(null);
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [copiedShareUrl, setCopiedShareUrl] = useState(false);

  const flashNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((prev) => (prev === msg ? null : prev)), 3500);
  };

  const loadList = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchManageLessonPlans(baseUrl, token, {
        status: statusFilter,
        search: searchQuery.trim() || undefined,
      });
      setLessons(res.lessons || []);
      setCounts(res.counts);
      setPerms(res.permissions);
      setAirframeOptions(res.airframe_options || []);
      setCertOptions(res.certificate_options || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load lesson plans.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, token, statusFilter, searchQuery]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const hydrateEditorFromDetail = (detail: LessonPlanManageDetail) => {
    const source = detail.draft_revision ?? detail.published_revision;
    setActiveDetail(detail);
    setIsCreating(false);
    setTitle(source?.title || '');
    setSummary(source?.summary || '');
    if (source?.pages && source.pages.length > 0) {
      setPages(
        source.pages.map((p) => ({
          id: p.id ?? null,
          title: p.title || 'Overview',
          content_markdown: p.content_markdown || '',
          content_json: p.content_json ?? null,
          instructor_notes_markdown: p.instructor_notes_markdown || '',
          instructor_notes_json: p.instructor_notes_json ?? null,
          estimated_duration_minutes: p.estimated_duration_minutes
            ? String(p.estimated_duration_minutes)
            : '',
        }))
      );
    } else {
      setPages([
        {
          id: null,
          title: 'Overview',
          content_markdown: source?.content_markdown || '',
          instructor_notes_markdown: source?.instructor_notes_markdown || '',
          estimated_duration_minutes: source?.estimated_duration_minutes
            ? String(source.estimated_duration_minutes)
            : '',
        },
      ]);
    }
    setActivePageIdx(0);
    setDuration(source?.estimated_duration_minutes ? String(source.estimated_duration_minutes) : '');
    setChangeSummary(source?.change_summary || '');
    setSelectedAirframeIds(detail.airframes.map((a) => a.id));
    setSelectedCertIds(detail.certificates.map((c) => c.id));
    setPendingAnchor(null);
    setReplyToId(null);
    setCommentBody('');
  };

  const openNewLesson = () => {
    setActiveDetail(null);
    setIsCreating(true);
    setTitle('');
    setSummary('');
    setPages([
      {
        id: null,
        title: 'Overview',
        content_markdown: '',
        instructor_notes_markdown: '',
        estimated_duration_minutes: '',
      },
    ]);
    setActivePageIdx(0);
    setDuration('');
    setChangeSummary('Initial draft');
    setSelectedAirframeIds([]);
    setSelectedCertIds([]);
    setShowNotesEditor(false);
    setErrorMsg(null);
  };

  const openLesson = async (id: number) => {
    setIsLoadingDetail(true);
    setErrorMsg(null);
    try {
      const res = await fetchManageLessonPlan(baseUrl, id, token);
      hydrateEditorFromDetail(res.lesson);
      setPerms(res.permissions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to open lesson plan.');
    } finally {
      setIsLoadingDetail(false);
    }
  };

  const mediaConfig = useMemo(
    () => ({
      onUploadImage: (file: File) => uploadCompanionMedia(baseUrl, file, 'lesson_plans', token),
      onUploadVideo: (file: File) => uploadCompanionMedia(baseUrl, file, 'lesson_plans', token),
      allowYouTubeEmbed: true,
    }),
    [baseUrl, token]
  );

  const buildSavePayload = () => ({
    title: title.trim(),
    summary: summary.trim() || null,
    estimated_duration_minutes: duration ? Number(duration) : null,
    change_summary: changeSummary.trim() || null,
    pages: pages.map((p, idx) => ({
      id: p.id ?? null,
      title: p.title.trim() || `Section ${idx + 1}`,
      content_markdown: p.content_markdown,
      content_json: p.content_json ?? null,
      instructor_notes_markdown: p.instructor_notes_markdown.trim() || null,
      instructor_notes_json: p.instructor_notes_json ?? null,
      estimated_duration_minutes: p.estimated_duration_minutes
        ? Number(p.estimated_duration_minutes)
        : null,
    })),
    airframe_ids: selectedAirframeIds,
    certificate_ids: selectedCertIds,
  });

  const handleSaveDraft = async () => {
    if (!title.trim() || pages.every((p) => !p.content_markdown.trim())) {
      setErrorMsg('Title and at least one page with content are required.');
      return;
    }
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (isCreating) {
        const res = await createLessonPlan(baseUrl, buildSavePayload(), token);
        hydrateEditorFromDetail(res.lesson);
        flashNotice('Draft created.');
      } else if (activeDetail) {
        const res = await updateLessonPlan(baseUrl, activeDetail.id, buildSavePayload(), token);
        hydrateEditorFromDetail(res.lesson);
        flashNotice('Draft saved.');
      }
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!activeDetail) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await updateLessonPlan(baseUrl, activeDetail.id, buildSavePayload(), token);
      const res = await submitLessonPlanForReview(baseUrl, activeDetail.id, token);
      hydrateEditorFromDetail(res.lesson);
      flashNotice('Submitted for Council review.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit for review.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!activeDetail) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await updateLessonPlan(baseUrl, activeDetail.id, buildSavePayload(), token);
      const res = await publishLessonPlan(baseUrl, activeDetail.id, changeSummary.trim() || undefined, token);
      hydrateEditorFromDetail(res.lesson);
      flashNotice(`Published v${res.lesson.current_version}! Draft comments are hidden from members.`);
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRequestChanges = async () => {
    if (!activeDetail) return;
    const feedback = window.prompt('Feedback for the author (optional):') ?? '';
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await requestLessonPlanChanges(baseUrl, activeDetail.id, feedback, token);
      hydrateEditorFromDetail(res.lesson);
      flashNotice('Returned to draft with feedback.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to request changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardDraft = async () => {
    if (!activeDetail || !window.confirm('Discard all unpublished draft changes?')) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await discardLessonPlanDraft(baseUrl, activeDetail.id, token);
      hydrateEditorFromDetail(res.lesson);
      flashNotice('Draft discarded.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to discard draft.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreRevision = async (revisionId: number) => {
    if (!activeDetail) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await restoreLessonPlanRevision(baseUrl, activeDetail.id, revisionId, token);
      hydrateEditorFromDetail(res.lesson);
      setSideTab('comments');
      flashNotice('Revision cloned into a new draft.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to restore revision.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!activeDetail) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res =
        activeDetail.status === 'archived'
          ? await unarchiveLessonPlan(baseUrl, activeDetail.id, token)
          : await archiveLessonPlan(baseUrl, activeDetail.id, token);
      hydrateEditorFromDetail(res.lesson);
      flashNotice(activeDetail.status === 'archived' ? 'Lesson restored.' : 'Lesson archived.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update archive status.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!activeDetail || !window.confirm(`Delete "${title || 'this lesson'}"?`)) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await deleteLessonPlan(baseUrl, activeDetail.id, token);
      setActiveDetail(null);
      setIsCreating(false);
      flashNotice('Lesson deleted.');
      void loadList();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete lesson.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublicLinkAction = async (action: 'enable' | 'disable' | 'regenerate') => {
    if (!activeDetail) return;
    setErrorMsg(null);
    try {
      const res = await updateLessonPlanPublicLink(baseUrl, activeDetail.id, action, token);
      setActiveDetail((prev) =>
        prev
          ? {
              ...prev,
              public_share_enabled: res.public_share_enabled,
              public_share_token: res.public_share_token,
              public_share_created_at: res.public_share_created_at,
            }
          : prev
      );
      flashNotice(
        action === 'disable'
          ? 'Public share link revoked.'
          : action === 'regenerate'
          ? 'Public share link regenerated.'
          : 'Public share link enabled.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update public link.');
    }
  };

  const handleAddComment = async () => {
    if (!activeDetail || !activeDetail.draft_revision || !commentBody.trim()) return;
    setErrorMsg(null);
    try {
      const created = await createLessonPlanComment(
        baseUrl,
        activeDetail.id,
        {
          revision_id: activeDetail.draft_revision.id,
          page_id: currentEditorPage?.id ?? null,
          parent_id: replyToId,
          body: commentBody.trim(),
          anchor_quote: pendingAnchor?.quote || null,
          anchor_start: pendingAnchor?.start ?? null,
          anchor_end: pendingAnchor?.end ?? null,
          anchor_line: pendingAnchor?.line ?? null,
          anchor_field: pendingAnchor?.field || 'content',
        },
        token
      );
      setActiveDetail((prev) =>
        prev ? { ...prev, comments: [...prev.comments, created] } : prev
      );
      setCommentBody('');
      setPendingAnchor(null);
      setReplyToId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to post comment.');
    }
  };

  const handleToggleResolve = async (comment: LessonPlanComment) => {
    if (!activeDetail) return;
    try {
      const updated = await toggleResolveLessonPlanComment(baseUrl, activeDetail.id, comment.id, token);
      setActiveDetail((prev) =>
        prev
          ? { ...prev, comments: prev.comments.map((c) => (c.id === updated.id ? updated : c)) }
          : prev
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update comment.');
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!activeDetail) return;
    try {
      await deleteLessonPlanComment(baseUrl, activeDetail.id, commentId, token);
      setActiveDetail((prev) =>
        prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== commentId) } : prev
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete comment.');
    }
  };

  const publicShareApiUrl = activeDetail?.public_share_token
    ? `${normalizeCompanionBaseUrl(baseUrl).replace(/\/api\/v1\/companion\/?$/, '')}/lessons/shared/${activeDetail.public_share_token}`
    : '';

  const toggleId = (list: number[], id: number, setter: React.Dispatch<React.SetStateAction<number[]>>) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  if (isLoadingDetail) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
        <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
        <span>Loading lesson plan editor...</span>
      </div>
    );
  }

  if (isCreating || activeDetail) {
    const canPublish = Boolean(perms?.can_publish);
    const hasDraft = Boolean(isCreating || activeDetail?.draft_revision);
    const topComments = (activeDetail?.comments || []).filter((c) => !c.parent_id);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveDetail(null);
                setIsCreating(false);
                void loadList();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-200 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Lesson Plans</span>
            </button>

            {activeDetail && (
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider ${
                  STATUS_BADGE[activeDetail.status] || STATUS_BADGE.draft
                }`}
              >
                {STATUS_LABEL[activeDetail.status] || activeDetail.status}
                {activeDetail.current_version > 0 ? ` · v${activeDetail.current_version}` : ''}
              </span>
            )}
            {activeDetail?.has_unpublished_draft && activeDetail.status === 'published' && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase">
                Unpublished Draft
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveDraft()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-100 cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk className="w-3.5 h-3.5 text-amber-400" />
              <span>{isSaving ? 'Saving...' : 'Save Draft'}</span>
            </button>

            {activeDetail && hasDraft && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSubmitForReview()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs font-semibold text-sky-200 cursor-pointer disabled:opacity-50"
              >
                <PaperPlaneTilt className="w-3.5 h-3.5" />
                <span>Submit for Review</span>
              </button>
            )}

            {canPublish && activeDetail && hasDraft && (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleRequestChanges()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-500/35 text-xs font-semibold text-amber-300 cursor-pointer disabled:opacity-50"
                >
                  <span>Request Changes</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handlePublish()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-xs font-bold text-stone-950 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle className="w-3.5 h-3.5" weight="bold" />
                  <span>Publish v{(activeDetail.current_version || 0) + 1}</span>
                </button>
              </>
            )}

            {activeDetail?.has_unpublished_draft && activeDetail.published_revision && (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleDiscardDraft()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-rose-950/50 border border-stone-800 text-xs text-rose-300 cursor-pointer"
              >
                <span>Discard Draft</span>
              </button>
            )}

            {canPublish && activeDetail && (
              <>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleArchiveToggle()}
                  className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                  title={activeDetail.status === 'archived' ? 'Unarchive' : 'Archive'}
                >
                  <Archive className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleDelete()}
                  className="p-1.5 rounded-xl bg-stone-900 hover:bg-rose-950/50 border border-stone-800 text-rose-300 cursor-pointer"
                  title="Delete lesson plan"
                >
                  <Trash className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {noticeMsg && (
          <div className="px-4 py-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{noticeMsg}</span>
          </div>
        )}
        {errorMsg && (
          <div className="px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4" />
            <span>{errorMsg}</span>
          </div>
        )}
        {activeDetail?.draft_revision?.review_feedback && (
          <div className="px-4 py-3 rounded-xl bg-amber-950/40 border border-amber-500/40 text-xs text-amber-200">
            <span className="font-bold">Council Review Feedback:</span>{' '}
            {activeDetail.draft_revision.review_feedback}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-4 items-start">
          {/* Left Editor Column */}
          <div className="p-5 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_140px] gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Case I Carrier Recovery Fundamentals"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                  Duration (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={600}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="45"
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                Summary
              </label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Brief overview shown on the Learning Zone card..."
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60 resize-y"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Linked Airframes ({selectedAirframeIds.length})
              </label>
              <div className="flex flex-wrap gap-1.5">
                {airframeOptions.map((af) => {
                  const selected = selectedAirframeIds.includes(af.id);
                  return (
                    <button
                      key={af.id}
                      type="button"
                      onClick={() => toggleId(selectedAirframeIds, af.id, setSelectedAirframeIds)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {af.abbreviation.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Linked Qualifications ({selectedCertIds.length})
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1">
                {certOptions.map((cert) => {
                  const selected = selectedCertIds.includes(cert.id);
                  return (
                    <button
                      key={cert.id}
                      type="button"
                      onClick={() => toggleId(selectedCertIds, cert.id, setSelectedCertIds)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {cert.code}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Multi-page Section Manager */}
            <div className="p-3 rounded-xl bg-stone-950/70 border border-stone-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Pages / Sections ({pages.length})
                </span>
                <button
                  type="button"
                  onClick={addPage}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" weight="bold" />
                  <span>Add Page</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {pages.map((pg, idx) => (
                  <button
                    key={pg.id ?? `new-${idx}`}
                    type="button"
                    onClick={() => setActivePageIdx(idx)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                      idx === safePageIdx
                        ? 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                        : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                    }`}
                  >
                    <span className="font-mono text-[10px] opacity-70">{idx + 1}.</span>
                    <span className="max-w-[160px] truncate">{pg.title || `Section ${idx + 1}`}</span>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2 items-end">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                    Page {safePageIdx + 1} Title
                  </label>
                  <input
                    type="text"
                    value={currentEditorPage?.title || ''}
                    onChange={(e) => updateCurrentPage({ title: e.target.value })}
                    placeholder="e.g. Cockpit Setup"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-stone-500 mb-1">
                    Est. Min
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={currentEditorPage?.estimated_duration_minutes || ''}
                    onChange={(e) => updateCurrentPage({ estimated_duration_minutes: e.target.value })}
                    placeholder="15"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={safePageIdx === 0}
                    onClick={() => movePage(safePageIdx, -1)}
                    className="px-2 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300 disabled:opacity-30 cursor-pointer"
                    title="Move page earlier"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    disabled={safePageIdx >= pages.length - 1}
                    onClick={() => movePage(safePageIdx, 1)}
                    className="px-2 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300 disabled:opacity-30 cursor-pointer"
                    title="Move page later"
                  >
                    →
                  </button>
                  <button
                    type="button"
                    disabled={pages.length <= 1}
                    onClick={() => removePage(safePageIdx)}
                    className="p-1.5 rounded-lg bg-stone-900 border border-stone-800 text-rose-300 disabled:opacity-30 cursor-pointer"
                    title="Delete this page"
                  >
                    <Trash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Page Content — {currentEditorPage?.title || 'Overview'} (supports images, MP4/WebM videos, and YouTube embeds)
              </label>
              <React.Suspense fallback={EDITOR_FALLBACK}>
                <BlokMarkdownEditor
                  documentKey={`${isCreating ? 'new' : activeDetail?.id ?? 'none'}-p${safePageIdx}-${currentEditorPage?.id ?? 'new'}`}
                  value={currentEditorPage?.content_markdown || ''}
                  jsonValue={currentEditorPage?.content_json ?? null}
                  onChange={(val) => updateCurrentPage({ content_markdown: val })}
                  onChangeJson={(json) => updateCurrentPage({ content_json: json })}
                  minHeightClass="min-h-[340px]"
                  media={mediaConfig}
                  onCommentSelection={
                    activeDetail?.draft_revision
                      ? (anchor) => {
                          setPendingAnchor({ ...anchor, field: 'content' });
                          setSideTab('comments');
                        }
                      : undefined
                  }
                  placeholder='Type "/" for blocks (Headings, Images, Videos, Tables, Callouts, YouTube)...'
                />
              </React.Suspense>
            </div>

            <div className="border border-stone-800 rounded-xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowNotesEditor((v) => !v)}
                className="w-full px-3.5 py-2.5 bg-stone-950/80 flex items-center justify-between text-xs font-semibold text-amber-300 cursor-pointer"
              >
                <span>Instructor Notes for &ldquo;{currentEditorPage?.title}&rdquo; (Private — never shown publicly)</span>
                <span className="text-[11px] text-stone-400">{showNotesEditor ? 'Hide' : 'Show'}</span>
              </button>
              {showNotesEditor && (
                <div className="p-3 bg-stone-950/40">
                  <React.Suspense fallback={EDITOR_FALLBACK}>
                    <BlokMarkdownEditor
                      documentKey={`${isCreating ? 'new' : activeDetail?.id ?? 'none'}-notes-p${safePageIdx}-${currentEditorPage?.id ?? 'new'}`}
                      value={currentEditorPage?.instructor_notes_markdown || ''}
                      jsonValue={currentEditorPage?.instructor_notes_json ?? null}
                      onChange={(val) => updateCurrentPage({ instructor_notes_markdown: val })}
                      onChangeJson={(json) => updateCurrentPage({ instructor_notes_json: json })}
                      minHeightClass="min-h-[160px]"
                      media={mediaConfig}
                      onCommentSelection={
                        activeDetail?.draft_revision
                          ? (anchor) => {
                              setPendingAnchor({ ...anchor, field: 'instructor_notes' });
                              setSideTab('comments');
                            }
                          : undefined
                      }
                      placeholder="Private grading tips, briefing notes, and common student pitfalls..."
                    />
                  </React.Suspense>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                Change Summary (for revision history)
              </label>
              <input
                type="text"
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="e.g. Updated groove comms and added HUD video walkthrough"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
              />
            </div>
          </div>

          {/* Right Sidebar: Public Link + Draft Comments + Revision History */}
          <aside className="space-y-4">
            {canPublish && activeDetail && (
              <div className="p-4 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-200">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <span>Public Share Link</span>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                      activeDetail.public_share_enabled
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {activeDetail.public_share_enabled ? 'Active' : 'Off'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-400">
                  Off by default. Exposes only the published version (never drafts, notes, or comments).
                </p>

                {activeDetail.public_share_enabled && publicShareApiUrl ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      readOnly
                      value={publicShareApiUrl}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-[10px] font-mono text-stone-300"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(publicShareApiUrl);
                          setCopiedShareUrl(true);
                          window.setTimeout(() => setCopiedShareUrl(false), 1800);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{copiedShareUrl ? 'Copied' : 'Copy'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublicLinkAction('regenerate')}
                        className="px-2.5 py-1 rounded-lg bg-stone-800 text-stone-200 text-[11px] font-semibold cursor-pointer"
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handlePublicLinkAction('disable')}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <LinkBreak className="w-3 h-3" />
                        <span>Revoke</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={activeDetail.status !== 'published'}
                    onClick={() => void handlePublicLinkAction('enable')}
                    className="w-full py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {activeDetail.status === 'published'
                      ? 'Create Public Link'
                      : 'Publish lesson first to enable'}
                  </button>
                )}
              </div>
            )}

            {activeDetail && (
              <div className="rounded-2xl bg-stone-900/85 border border-stone-800 overflow-hidden">
                <div className="grid grid-cols-3 border-b border-stone-800 bg-stone-950/60 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSideTab('comments')}
                    className={`py-2.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sideTab === 'comments' ? 'text-amber-300 border-b-2 border-amber-400' : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <ChatText className="w-3.5 h-3.5" />
                    <span>Comments</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideTab('history')}
                    className={`py-2.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sideTab === 'history' ? 'text-amber-300 border-b-2 border-amber-400' : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <ClockCounterClockwise className="w-3.5 h-3.5" />
                    <span>Revisions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSideTab('live')}
                    className={`py-2.5 inline-flex items-center justify-center gap-1 cursor-pointer ${
                      sideTab === 'live' ? 'text-amber-300 border-b-2 border-amber-400' : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Live</span>
                  </button>
                </div>

                <div className="p-3.5 space-y-3 max-h-[560px] overflow-y-auto">
                  {sideTab === 'comments' ? (
                    <>
                      <p className="text-[10px] text-stone-400 leading-snug bg-stone-950/70 border border-stone-800 rounded-lg p-2">
                        Internal draft review comments are hidden automatically once approved & published.
                      </p>

                      {!activeDetail.draft_revision ? (
                        <p className="text-xs text-stone-500 italic py-4 text-center">
                          No active draft. Save edits to start a new draft and enable review comments.
                        </p>
                      ) : (
                        <>
                          {pendingAnchor && (
                            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 space-y-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold">
                                  Anchored to line {pendingAnchor.line} ({pendingAnchor.field})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setPendingAnchor(null)}
                                  className="text-amber-300 hover:text-white cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              {pendingAnchor.quote && (
                                <p className="italic text-amber-100/90 line-clamp-2">
                                  &ldquo;{pendingAnchor.quote}&rdquo;
                                </p>
                              )}
                            </div>
                          )}

                          <div className="space-y-1.5">
                            <textarea
                              rows={2}
                              value={commentBody}
                              onChange={(e) => setCommentBody(e.target.value)}
                              placeholder={
                                replyToId
                                  ? 'Write a reply...'
                                  : 'Add a draft comment (or highlight text and click Comment in editor)...'
                              }
                              className="w-full px-2.5 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                            />
                            <div className="flex justify-between items-center">
                              {replyToId ? (
                                <button
                                  type="button"
                                  onClick={() => setReplyToId(null)}
                                  className="text-[10px] text-stone-400 hover:text-stone-200 cursor-pointer"
                                >
                                  Cancel reply
                                </button>
                              ) : (
                                <span />
                              )}
                              <button
                                type="button"
                                disabled={!commentBody.trim()}
                                onClick={() => void handleAddComment()}
                                className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                              >
                                Post Comment
                              </button>
                            </div>
                          </div>

                          <div className="space-y-2.5 pt-2 border-t border-stone-800">
                            {topComments.length === 0 ? (
                              <p className="text-xs text-stone-500 italic text-center py-2">
                                No comments on this draft yet.
                              </p>
                            ) : (
                              topComments.map((c) => {
                                const replies = activeDetail.comments.filter((r) => r.parent_id === c.id);
                                return (
                                  <div
                                    key={c.id}
                                    className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                                      c.resolved_at
                                        ? 'bg-stone-950/40 border-stone-800/70 opacity-70'
                                        : 'bg-stone-950 border-stone-800'
                                    }`}
                                  >
                                    {c.page_title && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const idx = pages.findIndex((p) => p.id === c.page_id);
                                          if (idx >= 0) setActivePageIdx(idx);
                                        }}
                                        className="text-[10px] font-bold text-sky-300 hover:underline cursor-pointer"
                                      >
                                        Page: {c.page_title}
                                      </button>
                                    )}
                                    {c.anchor_quote && (
                                      <div className="text-[10px] text-amber-300 border-l-2 border-amber-500/60 pl-2 italic">
                                        {c.anchor_line ? `L${c.anchor_line}: ` : ''}&ldquo;{c.anchor_quote}&rdquo;
                                      </div>
                                    )}
                                    {!c.anchor_quote && c.anchor_line && (
                                      <div className="text-[10px] text-amber-300 font-mono">
                                        Line {c.anchor_line}
                                      </div>
                                    )}
                                    <div className="flex items-center justify-between gap-2 text-[10px] text-stone-400">
                                      <span className="font-bold text-stone-200">{c.author?.callsign || 'Unknown'}</span>
                                      <span>{c.created_at ? formatShortDate(c.created_at) : ''}</span>
                                    </div>
                                    <p className="text-stone-300 leading-relaxed whitespace-pre-wrap">{c.body}</p>
                                    <div className="flex items-center gap-2 text-[10px] pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => setReplyToId(c.id)}
                                        className="text-sky-300 hover:underline cursor-pointer"
                                      >
                                        Reply
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleToggleResolve(c)}
                                        className="text-emerald-300 hover:underline cursor-pointer"
                                      >
                                        {c.resolved_at ? 'Reopen' : 'Resolve'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteComment(c.id)}
                                        className="text-rose-400 hover:underline cursor-pointer ml-auto"
                                      >
                                        Delete
                                      </button>
                                    </div>
                                    {replies.length > 0 && (
                                      <div className="pl-2.5 ml-1 border-l border-stone-800 space-y-1.5 pt-1">
                                        {replies.map((r) => (
                                          <div key={r.id} className="text-[11px] space-y-0.5">
                                            <div className="flex items-center justify-between text-[10px] text-stone-400">
                                              <span className="font-semibold text-stone-200">{r.author?.callsign}</span>
                                              <button
                                                type="button"
                                                onClick={() => void handleDeleteComment(r.id)}
                                                className="text-rose-400 hover:underline cursor-pointer"
                                              >
                                                Delete
                                              </button>
                                            </div>
                                            <p className="text-stone-300 whitespace-pre-wrap">{r.body}</p>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}
                    </>
                  ) : sideTab === 'history' ? (
                    <div className="space-y-2">
                      {activeDetail.revisions.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-stone-100">
                              {rev.version_number ? `v${rev.version_number}` : 'Draft'}
                            </span>
                            <span className="text-[10px] uppercase font-bold text-stone-400">
                              {rev.state.replace('_', ' ')}
                            </span>
                          </div>
                          {rev.change_summary && (
                            <p className="text-[11px] text-stone-300">{rev.change_summary}</p>
                          )}
                          <div className="text-[10px] text-stone-500">
                            {rev.author?.callsign || 'Unknown'} · {rev.created_at ? formatShortDate(rev.created_at) : ''}
                          </div>
                          {rev.state !== 'draft' && (
                            <button
                              type="button"
                              onClick={() => void handleRestoreRevision(rev.id)}
                              className="text-[10px] text-amber-300 hover:underline cursor-pointer pt-0.5"
                            >
                              Restore to new draft
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : activeDetail.published_revision ? (
                    <div className="space-y-2">
                      <div className="text-[11px] text-emerald-300 font-semibold">
                        Live Published v{activeDetail.published_revision.version_number}
                      </div>
                      <MarkdownViewer content={activeDetail.published_revision.content_markdown || ''} compact />
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500 italic py-4 text-center">
                      Not published yet.
                    </p>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-stone-900/80 border border-stone-800">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${counts.all})`],
              ['pending_review', `Pending Review (${counts.pending_review})`],
              ['draft', `Drafts (${counts.draft})`],
              ['has_draft', `Unpublished Changes (${counts.has_draft})`],
              ['published', `Published (${counts.published})`],
              ['archived', `Archived (${counts.archived})`],
            ] as Array<[StatusFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                statusFilter === key
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'bg-stone-950 border border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openNewLesson}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold cursor-pointer"
        >
          <Plus className="w-4 h-4" weight="bold" />
          <span>New Lesson Plan</span>
        </button>
      </div>

      <div className="relative">
        <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search drafts, published lessons, or summaries..."
          className="w-full pl-9 pr-4 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
        />
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
          <ArrowsClockwise className="w-5 h-5 text-amber-400 animate-spin" />
          <span>Loading lesson plans...</span>
        </div>
      ) : lessons.length === 0 ? (
        <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-stone-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-300">No lesson plans yet</p>
          <p className="text-xs text-stone-500">
            Create your first draft lesson plan and link it to airframes and qualifications.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {lessons.map((lesson) => (
            <button
              key={lesson.id}
              type="button"
              onClick={() => void openLesson(lesson.id)}
              className="w-full text-left p-4 rounded-2xl bg-stone-900/85 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display font-bold text-sm text-stone-100 truncate">
                    {lesson.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${
                      STATUS_BADGE[lesson.status] || STATUS_BADGE.draft
                    }`}
                  >
                    {STATUS_LABEL[lesson.status] || lesson.status}
                    {lesson.current_version > 0 ? ` · v${lesson.current_version}` : ''}
                  </span>
                  {lesson.has_unpublished_draft && lesson.status === 'published' && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold uppercase">
                      Draft Update
                    </span>
                  )}
                  {lesson.unresolved_comments_count > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[10px] font-bold">
                      <ChatText className="w-3 h-3" />
                      {lesson.unresolved_comments_count}
                    </span>
                  )}
                  {lesson.public_share_enabled && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                      <Globe className="w-3 h-3" />
                      Public Link
                    </span>
                  )}
                </div>
                {lesson.summary && (
                  <p className="text-xs text-stone-400 truncate max-w-2xl">{lesson.summary}</p>
                )}
                <div className="flex flex-wrap gap-1">
                  {lesson.airframes.map((af) => (
                    <span
                      key={af.id}
                      className="px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-sky-300 text-[10px] font-semibold"
                    >
                      {af.abbreviation.toUpperCase()}
                    </span>
                  ))}
                  {lesson.certificates.map((cert) => (
                    <span
                      key={cert.id}
                      className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[10px] font-semibold"
                    >
                      {cert.code}
                    </span>
                  ))}
                </div>
              </div>
              <div className="text-[11px] text-stone-500 shrink-0 text-right">
                <div>{lesson.updated_at ? formatShortDate(lesson.updated_at) : ''}</div>
                <div>by {lesson.updater?.callsign || lesson.creator?.callsign || 'Unknown'}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
