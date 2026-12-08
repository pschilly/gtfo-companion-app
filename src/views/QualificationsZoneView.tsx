import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowSquareOut,
  BookmarkSimple,
  CaretDown,
  CaretUp,
  Certificate,
  CheckCircle,
  Clock,
  Compass,
  Funnel,
  GraduationCap,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  ShieldCheck,
  Sparkle,
  Star,
  Target,
  Trash,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { PageHeader } from '../components/PageHeader';
import { QualificationCrudModal } from '../components/QualificationCrudModal';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { useApp } from '../context/AppContext';
import {
  createQualification,
  deleteQualification,
  fetchQualificationsFull,
  QualificationMutationPayload,
  updateQualification,
} from '../services/qualificationService';
import {
  InstructorTopicGroup,
  QualificationAirframeOption,
  QualificationCourse,
} from '../types';

const HtmlRenderer: React.FC<{ html: string; className?: string }> = ({ html, className = '' }) => {
  if (!html) return null;
  return (
    <div
      className={`prose prose-invert prose-xs max-w-none text-stone-300 leading-relaxed [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-0.5 [&_strong]:text-amber-300 [&_em]:text-stone-200 ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

export const QualificationsZoneView: React.FC = () => {
  const {
    qualificationsCatalog,
    isLoadingTaskforce,
    refreshTaskforceData,
    memberProfile,
    settings,
    userSession,
    permissions,
    devPermissionOverrides,
    setActiveTab: setAppActiveTab,
    setSelectedRosterMemberId,
    toggleTrackedQualification,
    isQualificationTracked,
    selectedQualificationTarget,
    setSelectedQualificationTarget,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'all' | 'tracked' | 'issued' | 'instructors'>('all');
  const [selectedAirframe, setSelectedAirframe] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<number, boolean>>({});

  // Full LMS + Instructors + CRUD state
  const [liveCourses, setLiveCourses] = useState<QualificationCourse[] | null>(null);
  const [instructorTopics, setInstructorTopics] = useState<InstructorTopicGroup[]>([]);
  const [airframeOptions, setAirframeOptions] = useState<QualificationAirframeOption[]>([]);
  const [serverQualPerms, setServerQualPerms] = useState(permissions.crud.qualifications);
  const [isCrudOpen, setIsCrudOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<QualificationCourse | null>(null);
  const [isSavingCrud, setIsSavingCrud] = useState(false);
  const [crudError, setCrudError] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<number | null>(null);

  const loadFullQualifications = useCallback(async () => {
    try {
      const res = await fetchQualificationsFull(
        settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl,
        userSession?.accessToken
      );
      if (Array.isArray(res.qualifications)) {
        setLiveCourses(res.qualifications);
      }
      if (Array.isArray(res.instructor_topics)) {
        setInstructorTopics(res.instructor_topics);
      }
      if (Array.isArray(res.airframe_options)) {
        setAirframeOptions(res.airframe_options);
      }
      if (res.permissions) {
        setServerQualPerms(res.permissions);
      }
    } catch {
      // Fall back to context qualificationsCatalog
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken]);

  useEffect(() => {
    void loadFullQualifications();
  }, [loadFullQualifications]);

  const effectiveCourses = liveCourses ?? qualificationsCatalog;
  const effectiveQualPerms =
    import.meta.env.DEV && devPermissionOverrides.enabled
      ? permissions.crud.qualifications
      : serverQualPerms || permissions.crud.qualifications;
  const canManageQualifications = Boolean(effectiveQualPerms?.can_manage);

  const handleSaveQualification = async (payload: QualificationMutationPayload) => {
    setIsSavingCrud(true);
    setCrudError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      if (editingCourse) {
        await updateQualification(baseUrl, editingCourse.id, payload, userSession?.accessToken);
      } else {
        await createQualification(baseUrl, payload, userSession?.accessToken);
      }
      setIsCrudOpen(false);
      setEditingCourse(null);
      await loadFullQualifications();
      void refreshTaskforceData();
    } catch (err) {
      setCrudError(err instanceof Error ? err.message : 'Unable to save qualification.');
    } finally {
      setIsSavingCrud(false);
    }
  };

  const handleDeleteQualification = async (course: QualificationCourse) => {
    if (!window.confirm(`Delete qualification "${course.code} — ${course.name}"?`)) return;
    setDeletingCourseId(course.id);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await deleteQualification(baseUrl, course.id, userSession?.accessToken);
      await loadFullQualifications();
      void refreshTaskforceData();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Unable to delete qualification.');
    } finally {
      setDeletingCourseId(null);
    }
  };

  useEffect(() => {
    if (!selectedQualificationTarget || qualificationsCatalog.length === 0) return;

    const needle = selectedQualificationTarget.trim().toLowerCase();
    const match = qualificationsCatalog.find(
      (c) =>
        String(c.id) === needle ||
        c.code.toLowerCase() === needle ||
        c.slug.toLowerCase() === needle
    );

    if (match) {
      setActiveTab('all');
      setSelectedAirframe('all');
      setSelectedCategory('all');
      setSearchQuery('');
      setExpandedCourseIds((prev) => ({ ...prev, [match.id]: true }));
      window.setTimeout(() => {
        const el = document.getElementById(`qual-course-${match.id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 80);
    }

    setSelectedQualificationTarget(null);
  }, [selectedQualificationTarget, qualificationsCatalog, setSelectedQualificationTarget]);

  const trackedIds = settings.trackedQualificationIds || [];

  // Issued cert codes/slugs for cross-checking
  const issuedCertCodes = useMemo(() => {
    const set = new Set<string>();
    (memberProfile.certificates || []).forEach((c) => {
      if (c.code) set.add(c.code.toUpperCase());
      if (c.slug) set.add(c.slug.toLowerCase());
      if (c.id) set.add(String(c.id));
    });
    return set;
  }, [memberProfile.certificates]);

  const isCourseIssued = (course: QualificationCourse): boolean => {
    if (issuedCertCodes.has(String(course.id))) return true;
    if (course.code && issuedCertCodes.has(course.code.toUpperCase())) return true;
    if (course.slug && issuedCertCodes.has(course.slug.toLowerCase())) return true;
    return false;
  };

  // Derive unique airframes for filtering (never show "Airframe Agnostic")
  const availableAirframes = useMemo(() => {
    const isAgnostic = (val?: string | null) =>
      Boolean(val && val.trim().toLowerCase() === 'airframe agnostic');
    const set = new Set<string>();
    effectiveCourses.forEach((c) => {
      if (c.airframe && !isAgnostic(c.airframe)) set.add(c.airframe);
      if (c.airframes) {
        c.airframes.forEach((af) => {
          if (!isAgnostic(af)) set.add(af);
        });
      }
    });
    instructorTopics.forEach((t) => {
      if (t.topic && !isAgnostic(t.topic)) set.add(t.topic);
    });
    return Array.from(set).sort();
  }, [effectiveCourses, instructorTopics]);

  // Derive unique categories for filtering
  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    effectiveCourses.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return Array.from(set).sort();
  }, [effectiveCourses]);

  // Filter courses based on activeTab, airframe, category, and search
  const filteredCourses = useMemo(() => {
    return effectiveCourses.filter((course) => {
      const isIssued = isCourseIssued(course);
      const isTracked = isQualificationTracked(course.id);

      if (activeTab === 'tracked' && !isTracked) return false;
      if (activeTab === 'issued' && !isIssued) return false;

      if (selectedAirframe !== 'all') {
        const matchesAirframe =
          course.airframe === selectedAirframe ||
          (course.airframes && course.airframes.includes(selectedAirframe));
        if (!matchesAirframe) return false;
      }

      if (selectedCategory !== 'all' && course.category !== selectedCategory) {
        return false;
      }

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        course.code.toLowerCase().includes(q) ||
        course.name.toLowerCase().includes(q) ||
        (course.airframe && course.airframe.toLowerCase().includes(q)) ||
        course.category.toLowerCase().includes(q) ||
        (course.description && course.description.toLowerCase().includes(q)) ||
        course.requirements.some(
          (r) =>
            r.skill.toLowerCase().includes(q) ||
            r.benchmarks.toLowerCase().includes(q)
        )
      );
    });
  }, [
    qualificationsCatalog,
    activeTab,
    selectedAirframe,
    selectedCategory,
    searchQuery,
    issuedCertCodes,
    trackedIds,
  ]);

  const toggleCourseExpand = (id: number) => {
    setExpandedCourseIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const all: Record<number, boolean> = {};
    filteredCourses.forEach((c) => {
      all[c.id] = true;
    });
    setExpandedCourseIds(all);
  };

  const collapseAll = () => {
    setExpandedCourseIds({});
  };

  const isAllExpanded =
    filteredCourses.length > 0 &&
    filteredCourses.every((c) => expandedCourseIds[c.id]);

  // Calculate LMS readiness stats
  const totalCoursesCount = effectiveCourses.length;
  const trackedCoursesCount = effectiveCourses.filter((c) => isQualificationTracked(c.id)).length;
  const earnedCredentialsCount = (memberProfile.certificates || []).length;
  const totalInstructorsCount = useMemo(() => {
    const ids = new Set<number>();
    instructorTopics.forEach((t) => t.instructors.forEach((i) => ids.add(i.id)));
    return ids.size;
  }, [instructorTopics]);

  const filteredInstructorTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return instructorTopics.filter((topic) => {
      if (selectedAirframe !== 'all' && topic.topic !== selectedAirframe) return false;
      if (!q) return true;
      return (
        topic.topic.toLowerCase().includes(q) ||
        (topic.squadron || '').toLowerCase().includes(q) ||
        topic.instructors.some((i) => i.callsign.toLowerCase().includes(q))
      );
    });
  }, [instructorTopics, searchQuery, selectedAirframe]);

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      {/* Top Banner */}
      <PageHeader
        ariaLabel="Qualifications breadcrumb"
        breadcrumbs={[
          { label: 'S3 - Training', icon: <GraduationCap className="w-3.5 h-3.5" /> },
          {
            label: 'Qualifications',
            icon: <GraduationCap className="w-3.5 h-3.5" />,
            badge: totalCoursesCount || undefined,
          },
        ]}
        title="Qualifications"
        subtitle="Task Force check flights, tactical syllabus tracks, certification requirements, and topic instructors."
        actions={
          <>
            {canManageQualifications && (
              <button
                type="button"
                onClick={() => {
                  setEditingCourse(null);
                  setCrudError(null);
                  setIsCrudOpen(true);
                }}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>New Qualification</span>
              </button>
            )}

            <ShareLinkButton target={{ type: 'qualifications' }} label="Share" className="h-10" />

            <a
              href={STATIC_CONFIG.kbUrl}
              target="_blank"
              rel="noreferrer"
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <span>Knowledge Base Syllabus</span>
              <ArrowSquareOut className="w-3.5 h-3.5 text-stone-400" />
            </a>

            <button
              onClick={() => {
                void loadFullQualifications();
                refreshTaskforceData();
              }}
              disabled={isLoadingTaskforce}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-2 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Compass className={`w-3.5 h-3.5 text-amber-400 ${isLoadingTaskforce ? 'animate-spin' : ''}`} />
              <span>{isLoadingTaskforce ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </>
        }
      />

      {/* LMS KPI Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Available Qualifications</p>
            <p className="text-2xl font-bold font-display tabular-nums text-amber-400 mt-0.5">
              {totalCoursesCount}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Official Task Force Syllabi
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Tracked in Progress</p>
            <p className="text-2xl font-bold font-display tabular-nums text-sky-400 mt-0.5">
              {trackedCoursesCount}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Active in your training queue
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
            <BookmarkSimple className="w-5 h-5 text-sky-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Issued Credentials</p>
            <p className="text-2xl font-bold font-display tabular-nums text-emerald-400 mt-0.5">
              {earnedCredentialsCount}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Completed checkrides on record
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <CheckCircle className="w-5 h-5 text-emerald-400" />
          </div>
        </div>
      </div>

      {/* LMS Mode Navigation Tabs & Filters */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 p-3 rounded-2xl bg-stone-900/80 border border-stone-800">
        {/* Main Tab Switcher */}
        <div className="flex items-center gap-1 bg-stone-950 p-1 rounded-xl border border-stone-800 text-xs font-medium self-start lg:self-auto">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              activeTab === 'all'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>All ({totalCoursesCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('tracked')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              activeTab === 'tracked'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <BookmarkSimple className="w-3.5 h-3.5" />
            <span>Tracked ({trackedCoursesCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('issued')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              activeTab === 'issued'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <Certificate className="w-3.5 h-3.5" />
            <span>Earned ({earnedCredentialsCount})</span>
          </button>

          <button
            onClick={() => setActiveTab('instructors')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              activeTab === 'instructors'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'text-stone-400 hover:text-stone-200'
            }`}
          >
            <UsersThree className="w-3.5 h-3.5" />
            <span>Find Instructors ({totalInstructorsCount})</span>
          </button>
        </div>

        {/* Filters and Search */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5">
          {availableAirframes.length > 0 && (
            <select
              value={selectedAirframe}
              onChange={(e) => setSelectedAirframe(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-amber-500/60 w-full sm:w-auto"
            >
              <option value="all">All Airframes</option>
              {availableAirframes.map((af) => (
                <option key={af} value={af}>
                  {af}
                </option>
              ))}
            </select>
          )}

          {availableCategories.length > 0 && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs focus:outline-none focus:border-amber-500/60 w-full sm:w-auto"
            >
              <option value="all">All Categories</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          )}

          <div className="relative w-full sm:w-56">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search syllabus or skill..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={isAllExpanded ? collapseAll : expandAll}
            className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
          >
            {isAllExpanded ? (
              <>
                <CaretUp className="w-3.5 h-3.5 text-amber-400" />
                <span>Collapse All</span>
              </>
            ) : (
              <>
                <CaretDown className="w-3.5 h-3.5 text-amber-400" />
                <span>Expand All</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Qualifications Course Catalog */}
      {activeTab !== 'instructors' && (filteredCourses.length === 0 ? (
        <div className="p-12 rounded-2xl bg-stone-900/60 border border-stone-800 text-center space-y-3">
          <Certificate className="w-10 h-10 text-stone-600 mx-auto" />
          <h3 className="font-display font-semibold text-stone-300">
            {activeTab === 'tracked'
              ? 'No Tracked Qualifications Yet'
              : 'No Qualifications Match Filter'}
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            {activeTab === 'tracked'
              ? 'Click "+ Add to Tracked List" on any qualification from the course catalog to bookmark courses you are preparing for.'
              : 'Try clearing your search query or adjusting your filters.'}
          </p>
          {activeTab === 'tracked' && (
            <button
              onClick={() => setActiveTab('all')}
              className="mt-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs shadow"
            >
              Browse Course Catalog
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCourses.map((course) => {
            const isIssued = isCourseIssued(course);
            const isTracked = isQualificationTracked(course.id);
            const isExpanded = Boolean(expandedCourseIds[course.id]);

            return (
              <div
                id={`qual-course-${course.id}`}
                key={course.id}
                className={`rounded-2xl bg-stone-900/90 border transition-all overflow-hidden shadow-lg ${
                  isIssued
                    ? 'border-emerald-500/40 bg-gradient-to-br from-stone-900 via-stone-900 to-emerald-950/20'
                    : isTracked
                    ? 'border-amber-500/50 bg-gradient-to-br from-stone-900 via-stone-900 to-amber-950/20 ring-1 ring-amber-500/30'
                    : 'border-stone-800 hover:border-stone-700'
                }`}
              >
                {/* Course Header Banner */}
                <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Icon & Title info */}
                  <div
                    onClick={() => toggleCourseExpand(course.id)}
                    className="flex items-start gap-4 cursor-pointer select-none flex-1 min-w-0"
                  >
                    <div
                      className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border shadow-inner transition-transform group-hover:scale-105 ${
                        isIssued
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                          : isTracked
                          ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                          : 'bg-stone-950 border-stone-800 text-stone-400'
                      }`}
                    >
                      {isIssued ? (
                        <CheckCircle className="w-7 h-7" weight="fill" />
                      ) : isTracked ? (
                        <BookmarkSimple className="w-7 h-7" weight="fill" />
                      ) : (
                        <Certificate className="w-7 h-7" />
                      )}
                    </div>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded bg-stone-950 border border-stone-800 font-mono text-xs font-bold text-amber-300">
                          {course.code}
                        </span>
                        <h2 className="font-display font-bold text-stone-100 text-lg hover:text-amber-200 transition-colors">
                          {course.name}
                        </h2>

                        {isIssued && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                            <CheckCircle className="w-3 h-3 text-emerald-400" />
                            <span>ISSUED // CHECKRIDE PASSED</span>
                          </span>
                        )}

                        {isTracked && !isIssued && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                            <BookmarkSimple className="w-3 h-3 text-amber-400" />
                            <span>ACTIVE IN TRAINING QUEUE</span>
                          </span>
                        )}
                      </div>

                      {/* Course Metadata Strip */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                        {course.airframe && (
                          <span className="inline-flex items-center gap-1.5 text-stone-300">
                            <AirplaneTilt className="w-3.5 h-3.5 text-amber-400" />
                            <span>{course.airframe}</span>
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-400 text-[11px]">
                          {course.category}
                        </span>
                        {course.awardedRole && (
                          <span className="text-stone-400 capitalize">
                            Role: <strong className="text-stone-300">{course.awardedRole}</strong>
                          </span>
                        )}
                        <span className="text-emerald-400 font-mono font-bold flex items-center gap-1">
                          <Sparkle className="w-3.5 h-3.5" />
                          <span>+{course.xpValue.toLocaleString()} XP</span>
                        </span>
                        <span className="text-stone-500 tabular-nums">
                          {course.requirements.length} Syllabus Modules
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: LMS Action & Tracking Controls */}
                  <div className="flex flex-wrap items-center gap-2 self-start lg:self-center shrink-0">
                    {canManageQualifications && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCourse(course);
                            setCrudError(null);
                            setIsCrudOpen(true);
                          }}
                          className="p-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer"
                          title="Edit Qualification"
                        >
                          <PencilSimple className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingCourseId === course.id}
                          onClick={() => void handleDeleteQualification(course)}
                          className="p-2 rounded-xl bg-stone-950 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 transition-colors cursor-pointer disabled:opacity-50"
                          title="Delete Qualification"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      onClick={() => toggleTrackedQualification(course.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm ${
                        isTracked
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300'
                          : 'bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-amber-300'
                      }`}
                    >
                      {isTracked ? (
                        <>
                          <BookmarkSimple className="w-3.5 h-3.5 text-amber-400" weight="fill" />
                          <span>Tracked (In Queue)</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5 text-amber-400" />
                          <span>Add to Tracked List</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => toggleCourseExpand(course.id)}
                      className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-stone-100 text-xs font-medium flex items-center gap-1 transition-colors"
                      title={isExpanded ? 'Collapse Syllabus' : 'Expand Syllabus'}
                    >
                      <span>{isExpanded ? 'Hide Details' : 'View Syllabus'}</span>
                      {isExpanded ? (
                        <CaretUp className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <CaretDown className="w-3.5 h-3.5 text-amber-400" />
                      )}
                    </button>

                    <ShareLinkButton
                      target={{ type: 'qualifications', target: course.code || course.id }}
                      iconOnly
                      title="Copy share link to this qualification"
                    />
                  </div>
                </div>

                {/* Expanded Syllabus & How to Obtain Breakdown */}
                {isExpanded && (
                  <div className="p-6 pt-4 border-t border-stone-800/80 bg-stone-950/40 space-y-6 animate-fadeIn">
                    {/* How to Obtain Instructions */}
                    <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                      <div className="flex items-center gap-2">
                        <Target className="w-4 h-4 text-amber-400 shrink-0" />
                        <h4 className="font-display font-bold text-amber-300 text-sm tracking-wide uppercase">
                          How to Obtain this Qualification
                        </h4>
                      </div>
                      <ol className="list-decimal pl-5 text-xs text-stone-300 space-y-1 leading-relaxed">
                        <li>
                          <strong>Airframe Readiness:</strong> Familiarize yourself with the{' '}
                          <span className="text-amber-300">{course.airframe || 'designated platform'}</span>{' '}
                          avionics, startup checklist, and flight profiles.
                        </li>
                        <li>
                          <strong>Syllabus Practice:</strong> Review and practice all required syllabus hops and skills outlined below in single-player or on the GTFO training server.
                        </li>
                        <li>
                          <strong>Schedule Check Flight:</strong> When confident, coordinate with a designated Squadron Instructor or Flight Leader in Discord to schedule your evaluation check flight.
                        </li>
                        <li>
                          <strong>Official Signoff:</strong> Upon meeting all checkride benchmarks, the instructor logs your pass and awards your certificate +{course.xpValue.toLocaleString()} XP.
                        </li>
                      </ol>
                    </div>

                    {/* Instructors for this Airframe / Topic */}
                    {course.instructors && course.instructors.length > 0 && (
                      <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/25 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <UsersThree className="w-4 h-4 text-sky-400 shrink-0" weight="duotone" />
                            <h4 className="font-display font-bold text-sky-300 text-xs tracking-wide uppercase">
                              Qualified Instructors ({course.instructors.length})
                            </h4>
                          </div>
                          <span className="text-[11px] text-stone-400">Click an instructor to open their dossier</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {course.instructors.map((inst) => (
                            <button
                              key={inst.id}
                              type="button"
                              onClick={() => {
                                setSelectedRosterMemberId(inst.id);
                                setAppActiveTab('roster');
                              }}
                              className="px-3 py-1.5 rounded-xl bg-stone-950/90 hover:bg-stone-900 border border-stone-800 hover:border-sky-500/40 text-xs text-stone-200 inline-flex items-center gap-2 transition-colors cursor-pointer"
                            >
                              <span className="font-semibold text-sky-300">{inst.callsign}</span>
                              {inst.rank && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-800 text-stone-400">
                                  {inst.rank}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Syllabus Hops Accordion / Grid */}
                    <div className="space-y-3">
                      <h4 className="text-xs uppercase text-stone-400 font-bold tracking-wider flex items-center gap-2">
                        <span>Required Training Syllabi &amp; Flight Hops</span>
                        <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] text-amber-400 tabular-nums">
                          {course.requirements.length} Hops
                        </span>
                      </h4>

                      {course.requirements.length === 0 ? (
                        <p className="text-xs text-stone-500 italic p-3 rounded-xl bg-stone-950 border border-stone-800">
                          No structured hops recorded for this syllabus yet. Check the Knowledge Base for guidelines.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {course.requirements.map((req, reqIdx) => (
                            <div
                              key={reqIdx}
                              className={`p-4 rounded-xl border ${
                                isIssued
                                  ? 'bg-emerald-950/15 border-emerald-500/30'
                                  : 'bg-stone-950/70 border-stone-800'
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                <div
                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                                    isIssued
                                      ? 'bg-emerald-500/15 border-emerald-500/40'
                                      : 'font-mono text-[11px] font-bold text-amber-300 bg-stone-900 border-stone-700'
                                  }`}
                                >
                                  {isIssued ? (
                                    <CheckCircle className="w-4 h-4 text-emerald-400" weight="fill" />
                                  ) : (
                                    String(reqIdx + 1).padStart(2, '0')
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <h5 className="font-display font-bold text-sm text-stone-200">
                                    {req.skill || `Module ${reqIdx + 1}`}
                                  </h5>
                                  <div className="mt-2 text-xs">
                                    <HtmlRenderer html={req.benchmarks} />
                                  </div>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {/* Dedicated Find Instructors Directory Tab */}
      {activeTab === 'instructors' && (
        <div className="space-y-4">
          {filteredInstructorTopics.length === 0 ? (
            <div className="p-10 rounded-2xl bg-stone-900/70 border border-stone-800 text-center space-y-2">
              <UsersThree className="w-10 h-10 text-stone-600 mx-auto" weight="duotone" />
              <p className="text-sm font-semibold text-stone-200">No instructors matched your filter</p>
              <p className="text-xs text-stone-400">Try clearing the search or airframe filter.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredInstructorTopics.map((topic) => (
                <div
                  key={topic.specialty_key ? `spec-${topic.specialty_key}` : `af-${topic.airframe_id}`}
                  className="p-5 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <AirplaneTilt className="w-4 h-4 text-amber-400" weight="duotone" />
                        <h3 className="font-display font-bold text-stone-100 text-sm">
                          {topic.topic}
                        </h3>
                        {topic.abbreviation && (
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[10px] font-mono text-stone-400">
                            {topic.abbreviation}
                          </span>
                        )}
                      </div>
                      {topic.squadron && (
                        <p className="text-xs text-stone-400 mt-0.5">{topic.squadron}</p>
                      )}
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-bold tabular-nums shrink-0">
                      {topic.instructor_count} Instructor{topic.instructor_count === 1 ? '' : 's'}
                    </span>
                  </div>

                  {topic.instructors.length === 0 ? (
                    <p className="text-xs text-stone-500 italic">
                      No active instructors currently assigned to this platform. Reach out to Squadron Leadership in Discord.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {topic.instructors.map((inst) => (
                        <button
                          key={inst.id}
                          type="button"
                          onClick={() => {
                            setSelectedRosterMemberId(inst.id);
                            setAppActiveTab('roster');
                          }}
                          className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-left transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-stone-100">{inst.callsign}</span>
                            {inst.rank && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">
                                {inst.rank}
                              </span>
                            )}
                          </div>
                          {inst.squadron && (
                            <div className="text-[11px] text-stone-500 mt-0.5">{inst.squadron}</div>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <QualificationCrudModal
        isOpen={isCrudOpen}
        editingCourse={editingCourse}
        airframeOptions={airframeOptions}
        isSaving={isSavingCrud}
        errorMsg={crudError}
        onClose={() => {
          setIsCrudOpen(false);
          setEditingCourse(null);
        }}
        onSubmit={handleSaveQualification}
      />
    </div>
  );
};
