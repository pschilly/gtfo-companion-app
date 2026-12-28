import React, { useMemo } from 'react';
import {
  AirplaneTilt,
  ArrowRight,
  BookOpen,
  BookmarkSimple,
  Certificate,
  Clock,
  GraduationCap,
  Sparkle,
  UsersThree,
} from '@phosphor-icons/react';
import { LessonPlanPublicItem } from '../services/lessonPlanService';
import { QualifiedAirframe, QualificationCourse } from '../types';
import { formatShortDate } from '../utils/formatters';

interface LearningZoneHomeTabProps {
  memberCallsign: string;
  inTrainingAirframes: QualifiedAirframe[];
  inTrainingCourses: QualificationCourse[];
  publishedLessons: LessonPlanPublicItem[];
  totalCoursesCount: number;
  earnedCredentialsCount: number;
  totalInstructorsCount: number;
  onOpenLesson: (lessonId: number) => void;
  onOpenQualification: (course: QualificationCourse) => void;
  onNavigateTab: (tab: 'all' | 'tracked' | 'issued' | 'lessons' | 'instructors') => void;
}

export const LearningZoneHomeTab: React.FC<LearningZoneHomeTabProps> = ({
  memberCallsign,
  inTrainingAirframes,
  inTrainingCourses,
  publishedLessons,
  totalCoursesCount,
  earnedCredentialsCount,
  totalInstructorsCount,
  onOpenLesson,
  onOpenQualification,
  onNavigateTab,
}) => {
  const { recommendedLessons, isPersonalized } = useMemo(() => {
    const airframeIds = new Set(inTrainingAirframes.map((af) => af.id));
    const certIds = new Set(inTrainingCourses.map((c) => c.id));

    const matched = publishedLessons.filter(
      (lesson) =>
        lesson.airframes.some((af) => airframeIds.has(af.id)) ||
        lesson.certificates.some((c) => certIds.has(c.id))
    );

    if (matched.length > 0) {
      return { recommendedLessons: matched.slice(0, 6), isPersonalized: true };
    }

    const recent = [...publishedLessons]
      .sort((a, b) => {
        const ta = a.published_at ? Date.parse(a.published_at) : 0;
        const tb = b.published_at ? Date.parse(b.published_at) : 0;
        return tb - ta;
      })
      .slice(0, 6);

    return { recommendedLessons: recent, isPersonalized: false };
  }, [inTrainingAirframes, inTrainingCourses, publishedLessons]);

  const hasActivePath = inTrainingAirframes.length > 0 || inTrainingCourses.length > 0;

  return (
    <div className="space-y-6">
      {/* Welcome / Continue Learning Hero */}
      <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-lg space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-400">
              <Sparkle className="w-3.5 h-3.5" weight="fill" />
              <span>Your Training Path</span>
            </div>
            <h2 className="font-display font-bold text-xl text-stone-100">
              {memberCallsign ? `Continue learning, ${memberCallsign}` : 'Continue your training'}
            </h2>
            <p className="text-xs text-stone-400">
              {hasActivePath
                ? 'Active airframes, tracked qualifications, and lesson plans tailored to what you are working on.'
                : 'Track a qualification or add an in-training airframe to personalize your recommended lesson plans.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('lessons')}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <BookOpen className="w-4 h-4" weight="bold" />
            <span>Browse Lesson Library</span>
          </button>
        </div>

        {/* In-Training Airframes & Tracked Qualifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* In-Training Airframes */}
          <div className="p-4 rounded-xl bg-stone-950/70 border border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
                <AirplaneTilt className="w-4 h-4" />
                <span>In-Training Airframes ({inTrainingAirframes.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab('instructors')}
                className="text-[11px] text-stone-400 hover:text-amber-300 cursor-pointer"
              >
                Find Instructors →
              </button>
            </div>

            {inTrainingAirframes.length === 0 ? (
              <p className="text-xs text-stone-500 italic py-2">
                No airframes currently marked as In Training on your dossier.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {inTrainingAirframes.map((af) => (
                  <div
                    key={af.id}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-stone-900 border border-sky-500/30 text-xs"
                  >
                    {af.imageUrl ? (
                      <img
                        src={af.imageUrl}
                        alt={af.name}
                        className="w-8 h-5 object-contain rounded shrink-0"
                      />
                    ) : (
                      <AirplaneTilt className="w-4 h-4 text-sky-400 shrink-0" />
                    )}
                    <div>
                      <div className="font-display font-bold text-stone-100 leading-tight">
                        {af.name}
                      </div>
                      <div className="text-[10px] text-sky-300 uppercase font-mono">
                        {af.abbreviation}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tracked / In-Training Qualifications */}
          <div className="p-4 rounded-xl bg-stone-950/70 border border-stone-800 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <BookmarkSimple className="w-4 h-4" />
                <span>Working On Qualifications ({inTrainingCourses.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab(inTrainingCourses.length > 0 ? 'tracked' : 'all')}
                className="text-[11px] text-stone-400 hover:text-amber-300 cursor-pointer"
              >
                {inTrainingCourses.length > 0 ? 'View Tracked →' : 'Browse Quals →'}
              </button>
            </div>

            {inTrainingCourses.length === 0 ? (
              <p className="text-xs text-stone-500 italic py-2">
                No qualifications pinned or in training yet. Open Qualifications to track a goal.
              </p>
            ) : (
              <div className="space-y-2">
                {inTrainingCourses.slice(0, 4).map((course) => {
                  const linkedCount = publishedLessons.filter((l) =>
                    l.certificates.some((c) => c.id === course.id)
                  ).length;
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => onOpenQualification(course)}
                      className="w-full text-left px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 transition-colors cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded shrink-0">
                            {course.code}
                          </span>
                          <span className="text-xs font-semibold text-stone-100 truncate">
                            {course.name}
                          </span>
                        </div>
                      </div>
                      <span className="text-[10px] text-stone-400 shrink-0">
                        {linkedCount > 0 ? `${linkedCount} lesson${linkedCount === 1 ? '' : 's'}` : 'Syllabus →'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recommended / Recently Published Lesson Plans */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-base text-stone-100">
              {isPersonalized ? 'Relevant Lesson Plans For You' : 'Recently Published Lesson Plans'}
            </h3>
            <p className="text-xs text-stone-400">
              {isPersonalized
                ? 'Matched to your in-training airframes and tracked qualifications.'
                : 'Latest approved training lessons ready to study.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('lessons')}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>All Lessons ({publishedLessons.length})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recommendedLessons.length === 0 ? (
          <div className="p-8 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-1.5">
            <BookOpen className="w-7 h-7 text-stone-600 mx-auto" />
            <p className="text-sm font-semibold text-stone-300">No published lessons yet</p>
            <p className="text-xs text-stone-500">
              Lessons authored by Specialists and approved by Council will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {recommendedLessons.map((lesson) => (
              <button
                key={lesson.id}
                type="button"
                onClick={() => onOpenLesson(lesson.id)}
                className="text-left p-4 rounded-2xl bg-stone-900/85 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 transition-all cursor-pointer flex flex-col gap-2.5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-display font-bold text-sm text-stone-100 leading-snug">
                    {lesson.title}
                  </h4>
                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold shrink-0">
                    v{lesson.version_number}
                  </span>
                </div>

                {lesson.summary && (
                  <p className="text-xs text-stone-400 line-clamp-2 leading-relaxed">
                    {lesson.summary}
                  </p>
                )}

                <div className="flex flex-wrap gap-1 mt-auto pt-1">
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

                <div className="flex items-center justify-between text-[11px] text-stone-500 pt-2 border-t border-stone-800/80">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {lesson.pages_count && lesson.pages_count > 1 ? `${lesson.pages_count} pages` : ''}
                    {lesson.pages_count && lesson.pages_count > 1 && lesson.estimated_duration_minutes ? ' · ' : ''}
                    {lesson.estimated_duration_minutes
                      ? `${lesson.estimated_duration_minutes} min`
                      : lesson.pages_count && lesson.pages_count > 1
                      ? ''
                      : 'Lesson Plan'}
                  </span>
                  <span>{lesson.published_at ? formatShortDate(lesson.published_at) : ''}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Quick Jump Hub Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('all')}
          className="text-left p-5 rounded-2xl bg-stone-900/80 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 transition-all cursor-pointer flex items-start gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <GraduationCap className="w-5 h-5" weight="duotone" />
          </div>
          <div>
            <div className="font-display font-bold text-sm text-stone-100">
              Qualifications Catalog
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {totalCoursesCount} syllabi · {earnedCredentialsCount} earned
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('lessons')}
          className="text-left p-5 rounded-2xl bg-stone-900/80 hover:bg-stone-900 border border-stone-800 hover:border-sky-500/40 transition-all cursor-pointer flex items-start gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
            <BookOpen className="w-5 h-5" weight="duotone" />
          </div>
          <div>
            <div className="font-display font-bold text-sm text-stone-100">
              Lesson Library
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {publishedLessons.length} published lessons across all airframes
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('instructors')}
          className="text-left p-5 rounded-2xl bg-stone-900/80 hover:bg-stone-900 border border-stone-800 hover:border-emerald-500/40 transition-all cursor-pointer flex items-start gap-3.5"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <UsersThree className="w-5 h-5" weight="duotone" />
          </div>
          <div>
            <div className="font-display font-bold text-sm text-stone-100">
              Find Instructors
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {totalInstructorsCount} endorsed specialists & trainers
            </p>
          </div>
        </button>
      </div>
    </div>
  );
};
