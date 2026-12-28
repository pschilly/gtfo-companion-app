import React from 'react';
import { BookOpen, GraduationCap } from '@phosphor-icons/react';
import { LessonLibraryTab } from '../components/LessonLibraryTab';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

export const LessonLibraryView: React.FC = () => {
  const {
    setActiveTab,
    setSelectedQualificationTarget,
    pendingLessonPlanId,
    setPendingLessonPlanId,
    pendingLessonCertFilterId,
    setPendingLessonCertFilterId,
  } = useApp();

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Lesson Library breadcrumb"
        breadcrumbs={[
          {
            label: 'S3 - Training',
            icon: <GraduationCap className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('training_overview'),
          },
          {
            label: 'Lesson Library',
            icon: <BookOpen className="w-3.5 h-3.5" />,
          },
        ]}
        title="Lesson Library"
        subtitle="Approved training lessons and multi-page ground school guides linked to airframes and qualifications."
      />

      <LessonLibraryTab
        initialLessonId={pendingLessonPlanId}
        onClearInitialLesson={() => setPendingLessonPlanId(null)}
        filterCertificateId={pendingLessonCertFilterId}
        onClearCertificateFilter={() => setPendingLessonCertFilterId(null)}
        onOpenQualification={(codeOrId) => {
          setSelectedQualificationTarget(codeOrId);
          setActiveTab('qualifications_zone');
        }}
      />
    </div>
  );
};
