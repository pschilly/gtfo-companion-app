import React, { useMemo } from 'react';
import { ArrowRight, BookmarkSimple, Certificate } from '@phosphor-icons/react';
import { useApp } from '../../context/AppContext';
import { partitionMemberCertificates } from '../../utils/qualifications';
import { getWidgetListLayout, HomeWidgetProps } from './types';

interface TrainingGoalItem {
  key: string;
  code: string;
  name: string;
  airframeOrCategory: string;
  xpValue: number;
  hopsCount: number;
}

export const TrackedQualificationsWidget: React.FC<HomeWidgetProps> = ({ colSpan }) => {
  const { memberProfile, qualificationsCatalog, settings, setActiveTab } = useApp();
  const { maxListCount, listContainerClass } = getWidgetListLayout(colSpan);

  const { issued: issuedCertificates, inTraining: serverInTrainingCertificates } = useMemo(
    () => partitionMemberCertificates(memberProfile.certificates),
    [memberProfile.certificates]
  );

  const trainingGoals = useMemo<TrainingGoalItem[]>(() => {
    const trackedIds = new Set(settings.trackedQualificationIds || []);
    const issuedIds = new Set(issuedCertificates.map((c) => c.id));
    const issuedCodes = new Set(issuedCertificates.map((c) => c.code.toUpperCase()).filter(Boolean));
    const issuedSlugs = new Set(issuedCertificates.map((c) => c.slug.toLowerCase()).filter(Boolean));

    const items: TrainingGoalItem[] = [];
    const seenIds = new Set<number>();
    const seenCodes = new Set<string>();

    for (const cert of serverInTrainingCertificates) {
      seenIds.add(cert.id);
      if (cert.code) seenCodes.add(cert.code.toUpperCase());
      items.push({
        key: `server-${cert.id}`,
        code: cert.code,
        name: cert.name,
        airframeOrCategory: cert.airframe || 'Qualification Track',
        xpValue: cert.xpValue || 0,
        hopsCount: cert.requirements?.length || 0,
      });
    }

    for (const course of qualificationsCatalog) {
      if (!trackedIds.has(course.id)) continue;
      const codeUpper = (course.code || '').toUpperCase();
      const slugLower = (course.slug || '').toLowerCase();
      if (
        issuedIds.has(course.id) ||
        (codeUpper && issuedCodes.has(codeUpper)) ||
        (slugLower && issuedSlugs.has(slugLower))
      ) {
        continue;
      }
      if (seenIds.has(course.id) || (codeUpper && seenCodes.has(codeUpper))) {
        continue;
      }
      seenIds.add(course.id);
      if (codeUpper) seenCodes.add(codeUpper);
      items.push({
        key: `local-${course.id}`,
        code: course.code,
        name: course.name,
        airframeOrCategory: course.airframe || course.category,
        xpValue: course.xpValue || 0,
        hopsCount: course.requirements?.length || 0,
      });
    }

    return items;
  }, [
    issuedCertificates,
    serverInTrainingCertificates,
    qualificationsCatalog,
    settings.trackedQualificationIds,
  ]);

  const trackedSlice = trainingGoals.slice(0, maxListCount);

  return (
    <>
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-stone-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <BookmarkSimple className="w-5 h-5" weight="fill" />
            </div>
            <div>
              <h3 className="font-display font-bold text-stone-100 text-base">
                In Training &amp; Pinned
              </h3>
              <p className="text-xs text-stone-400">
                Active training goals (not yet qualified)
              </p>
            </div>
          </div>

          <button
            onClick={() => setActiveTab('qualifications_zone')}
            className="text-xs font-medium text-sky-400 hover:text-sky-300 flex items-center gap-1 transition"
          >
            <span>Quals Zone</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </div>

        {trackedSlice.length > 0 ? (
          <div className={listContainerClass}>
            {trackedSlice.map((goal) => (
              <div
                key={goal.key}
                onClick={() => setActiveTab('qualifications_zone')}
                className="p-3 rounded-2xl bg-sky-950/15 border border-dashed border-sky-500/25 hover:border-sky-500/50 transition-all cursor-pointer group space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded text-[11px] font-mono font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                      {goal.code}
                    </span>
                    <span className="font-bold text-xs text-stone-100 group-hover:text-sky-300 transition truncate">
                      {goal.name}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold uppercase shrink-0">
                    IN TRAINING
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
                  <span className="truncate">{goal.airframeOrCategory}</span>
                  <span className="tabular-nums shrink-0 font-mono text-stone-300">
                    Target: +{goal.xpValue.toLocaleString()} XP
                    {goal.hopsCount > 0 ? ` · ${goal.hopsCount} ${goal.hopsCount === 1 ? 'Skill' : 'Skills'}` : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-4 py-7 px-4 text-center space-y-2">
            <Certificate className="w-7 h-7 text-stone-600 mx-auto" />
            <p className="text-xs text-stone-400">
              No qualifications currently pinned in your training queue.
            </p>
            <button
              onClick={() => setActiveTab('qualifications_zone')}
              className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300 font-semibold"
            >
              <span>Browse Qualifications Zone</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
        <span>{issuedCertificates.length} qualified certification(s)</span>
        <button
          onClick={() => setActiveTab('qualifications')}
          className="text-emerald-400 hover:text-emerald-300 font-semibold"
        >
          My Certifications &rarr;
        </button>
      </div>
    </>
  );
};
