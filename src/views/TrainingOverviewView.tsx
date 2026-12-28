import React, { useEffect, useMemo, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowRight,
  CalendarBlank,
  GraduationCap,
} from '@phosphor-icons/react';
import { LearningZoneHomeTab } from '../components/LearningZoneHomeTab';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchPublishedLessonPlans,
  LessonPlanPublicItem,
} from '../services/lessonPlanService';
import { fetchQualificationsFull } from '../services/qualificationService';
import { partitionMemberCertificates } from '../utils/qualifications';
import { formatShortDate } from '../utils/formatters';

export const TrainingOverviewView: React.FC = () => {
  const {
    memberProfile,
    qualificationsCatalog,
    trainingSortiesList,
    settings,
    userSession,
    setActiveTab,
    setSelectedQualificationTarget,
    setPendingLessonPlanId,
    setPendingLessonCertFilterId,
  } = useApp();

  const [publishedLessons, setPublishedLessons] = useState<LessonPlanPublicItem[]>([]);
  const [totalInstructorsCount, setTotalInstructorsCount] = useState(0);

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  useEffect(() => {
    let cancelled = false;
    fetchPublishedLessonPlans(baseUrl, userSession?.accessToken)
      .then((list) => {
        if (!cancelled) setPublishedLessons(list);
      })
      .catch(() => undefined);

    fetchQualificationsFull(baseUrl, userSession?.accessToken)
      .then((res) => {
        if (cancelled) return;
        const uniqueIds = new Set<number>();
        (res.instructor_topics || []).forEach((t) =>
          (t.instructors || []).forEach((inst) => uniqueIds.add(inst.id))
        );
        setTotalInstructorsCount(uniqueIds.size);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [baseUrl, userSession?.accessToken]);

  const { issued: issuedCertificates, inTraining: serverInTrainingCertificates } = useMemo(
    () => partitionMemberCertificates(memberProfile.certificates),
    [memberProfile.certificates]
  );

  const inTrainingAirframes = useMemo(
    () =>
      (memberProfile.qualifiedAirframes || []).filter(
        (af) => (af.status || '').toLowerCase() === 'in_training'
      ),
    [memberProfile.qualifiedAirframes]
  );

  const inTrainingCourses = useMemo(() => {
    const trackedIds = new Set(settings.trackedQualificationIds || []);
    const serverIds = new Set(serverInTrainingCertificates.map((c) => c.id));
    const issuedIds = new Set(issuedCertificates.map((c) => c.id));
    return qualificationsCatalog.filter(
      (c) => !issuedIds.has(c.id) && (serverIds.has(c.id) || trackedIds.has(c.id))
    );
  }, [
    qualificationsCatalog,
    settings.trackedQualificationIds,
    serverInTrainingCertificates,
    issuedCertificates,
  ]);

  const upcomingTrainingSorties = useMemo(
    () =>
      (trainingSortiesList || [])
        .filter((s) => !s.is_concluded)
        .slice(0, 3),
    [trainingSortiesList]
  );

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="S3 Training Overview breadcrumb"
        breadcrumbs={[
          {
            label: 'S3 - Training',
            icon: <GraduationCap className="w-3.5 h-3.5" />,
          },
          {
            label: 'Overview',
          },
        ]}
        title="Training Overview"
        subtitle="Your active airframes, tracked qualifications, relevant lesson plans, and upcoming training missions."
      />

      <LearningZoneHomeTab
        memberCallsign={memberProfile.callsign || ''}
        inTrainingAirframes={inTrainingAirframes}
        inTrainingCourses={inTrainingCourses}
        publishedLessons={publishedLessons}
        totalCoursesCount={qualificationsCatalog.length}
        earnedCredentialsCount={issuedCertificates.length}
        totalInstructorsCount={totalInstructorsCount}
        onOpenLesson={(lessonId) => {
          setPendingLessonCertFilterId(null);
          setPendingLessonPlanId(lessonId);
          setActiveTab('lesson_library');
        }}
        onOpenQualification={(course) => {
          setSelectedQualificationTarget(course.code || String(course.id));
          setActiveTab('qualifications_zone');
        }}
        onNavigateTab={(tab) => {
          if (tab === 'lessons') setActiveTab('lesson_library');
          else if (tab === 'instructors') setActiveTab('instructors');
          else setActiveTab('qualifications_zone');
        }}
      />

      {/* Upcoming Training Missions Strip */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-base text-stone-100">
              Upcoming Training Missions
            </h3>
            <p className="text-xs text-stone-400">
              Scheduled training sorties open for RSVP.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('training_missions')}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>All Training Missions</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {upcomingTrainingSorties.length === 0 ? (
          <div className="p-6 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-xs text-stone-500 text-center">
            No upcoming training missions scheduled right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {upcomingTrainingSorties.map((sortie) => (
              <button
                key={sortie.id}
                type="button"
                onClick={() => setActiveTab('training_missions')}
                className="text-left p-4 rounded-2xl bg-stone-900/85 hover:bg-stone-900 border border-stone-800 hover:border-sky-500/40 transition-all cursor-pointer space-y-2"
              >
                <div className="flex items-center gap-2 text-sky-300 text-xs font-bold">
                  <AirplaneTakeoff className="w-4 h-4 shrink-0" />
                  <span className="truncate">{sortie.title || sortie.name}</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                  <CalendarBlank className="w-3.5 h-3.5 text-stone-500" />
                  <span>
                    {sortie.scheduled_at
                      ? formatShortDate(sortie.scheduled_at)
                      : 'TBD'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
