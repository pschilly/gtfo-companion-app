import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  BookmarkSimple,
  Calendar,
  CaretDown,
  CaretUp,
  Certificate,
  CheckCircle,
  GraduationCap,
  ShieldCheck,
  Sparkle,
  SquaresFour,
  Trash,
  UserCheck,
} from '@phosphor-icons/react';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { toggleQualificationTraining } from '../services/qualificationService';
import { CertificateRequirement } from '../types';
import { formatShortDate } from '../utils/formatters';
import { isHtmlContent } from '../utils/markdown';
import { sanitizeRichHtml } from '../utils/sanitizeHtml';
import { partitionMemberCertificates } from '../utils/qualifications';

const HtmlRenderer: React.FC<{ html: string; className?: string }> = ({ html, className = '' }) => {
  if (!html) return null;
  if (!isHtmlContent(html)) {
    return <MarkdownViewer content={html} compact className={className} />;
  }
  return (
    <div
      className={`prose prose-invert prose-xs max-w-none text-stone-300 leading-relaxed [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-0.5 [&_strong]:text-amber-300 [&_em]:text-stone-200 ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }}
    />
  );
};

interface InTrainingItem {
  key: string;
  id: number;
  code: string;
  name: string;
  airframe?: string;
  awardedRole?: string;
  xpValue: number;
  startedAt?: string;
  requirements: CertificateRequirement[];
  source: 'server' | 'local';
  isLocallyTracked: boolean;
}

export const QualificationsView: React.FC = () => {
  const {
    memberProfile,
    qualificationsCatalog,
    settings,
    userSession,
    highlightedCertId,
    setActiveTab,
    syncMemberPortal,
    refreshTaskforceData,
    toggleTrackedQualification,
  } = useApp();
  const [expandedCertIds, setExpandedCertIds] = useState<Record<string, boolean>>({});
  const [unpinningKey, setUnpinningKey] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([syncMemberPortal(), refreshTaskforceData()]);
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, syncMemberPortal, refreshTaskforceData]);

  useEffect(() => {
    if (highlightedCertId) {
      setExpandedCertIds((prev) => ({
        ...prev,
        [`issued-${highlightedCertId}`]: true,
        [`training-${highlightedCertId}`]: true,
      }));
      setTimeout(() => {
        const el = document.getElementById(`cert-card-${highlightedCertId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 150);
    }
  }, [highlightedCertId]);

  const { issued: issuedCertificates, inTraining: serverInTrainingCertificates } = useMemo(
    () => partitionMemberCertificates(memberProfile.certificates),
    [memberProfile.certificates]
  );

  const inTrainingItems = useMemo<InTrainingItem[]>(() => {
    const trackedSet = new Set(settings.trackedQualificationIds || []);
    const issuedIds = new Set(issuedCertificates.map((c) => c.id));
    const issuedCodes = new Set(issuedCertificates.map((c) => c.code.toUpperCase()).filter(Boolean));
    const issuedSlugs = new Set(issuedCertificates.map((c) => c.slug.toLowerCase()).filter(Boolean));

    const items: InTrainingItem[] = [];
    const seenIds = new Set<number>();
    const seenCodes = new Set<string>();

    for (const cert of serverInTrainingCertificates) {
      seenIds.add(cert.id);
      if (cert.code) seenCodes.add(cert.code.toUpperCase());
      items.push({
        key: `server-${cert.id}`,
        id: cert.id,
        code: cert.code,
        name: cert.name,
        airframe: cert.airframe,
        awardedRole: cert.awardedRole,
        xpValue: cert.xpValue || 0,
        startedAt: cert.startedAt,
        requirements: cert.requirements || [],
        source: 'server',
        isLocallyTracked: trackedSet.has(cert.id),
      });
    }

    for (const course of qualificationsCatalog) {
      if (!trackedSet.has(course.id)) continue;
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
        id: course.id,
        code: course.code,
        name: course.name,
        airframe: course.airframe || undefined,
        awardedRole: course.awardedRole || undefined,
        xpValue: course.xpValue || 0,
        requirements: course.requirements || [],
        source: 'local',
        isLocallyTracked: true,
      });
    }

    return items;
  }, [
    issuedCertificates,
    serverInTrainingCertificates,
    qualificationsCatalog,
    settings.trackedQualificationIds,
  ]);

  const totalIssuedCertXp = useMemo(
    () => issuedCertificates.reduce((sum, c) => sum + (c.xpValue || 0), 0),
    [issuedCertificates]
  );

  // Unique airframes represented across earned (issued) certificates only
  const certifiedAirframes = useMemo(
    () => Array.from(new Set(issuedCertificates.map((c) => c.airframe).filter(Boolean))),
    [issuedCertificates]
  );

  const toggleCert = (key: string) => {
    setExpandedCertIds((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const expandAll = () => {
    const all: Record<string, boolean> = {};
    issuedCertificates.forEach((c) => {
      all[`issued-${c.id}`] = true;
    });
    inTrainingItems.forEach((item) => {
      all[`training-${item.id}`] = true;
    });
    setExpandedCertIds(all);
  };

  const collapseAll = () => {
    setExpandedCertIds({});
  };

  const hasAnyCertCards = issuedCertificates.length > 0 || inTrainingItems.length > 0;
  const isAllExpanded =
    hasAnyCertCards &&
    issuedCertificates.every((c) => expandedCertIds[`issued-${c.id}`]) &&
    inTrainingItems.every((item) => expandedCertIds[`training-${item.id}`]);

  const handleUnpinTrainingItem = async (item: InTrainingItem) => {
    if (unpinningKey) return;
    setUnpinningKey(item.key);
    try {
      if (item.source === 'server' && (userSession?.hasPortalToken || userSession?.accessToken)) {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        await toggleQualificationTraining(baseUrl, item.id, userSession?.accessToken);
        await syncMemberPortal();
      }
      if (item.isLocallyTracked) {
        toggleTrackedQualification(item.id);
      }
    } finally {
      setUnpinningKey(null);
    }
  };

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      {/* Header Banner */}
      <PageHeader
        ariaLabel="Certifications breadcrumb"
        breadcrumbs={[
          {
            label: 'Your Dossier',
            icon: <SquaresFour className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('dashboard'),
          },
          {
            label: 'Certifications',
            icon: <Certificate className="w-3.5 h-3.5" />,
            badge: issuedCertificates.length || undefined,
          },
        ]}
        title="Certifications & Credentials"
        subtitle="Official flight qualifications earned, separated from active In Training & Pinned goals."
        actions={
          <>
            {hasAnyCertCards && (
              <button
                onClick={isAllExpanded ? collapseAll : expandAll}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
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
            )}

            <button
              type="button"
              onClick={() => setActiveTab('qualifications_zone')}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
            >
              <GraduationCap className="w-3.5 h-3.5 text-sky-400" />
              <span>Qualifications Zone</span>
            </button>

            <a
              href={STATIC_CONFIG.kbUrl}
              target="_blank"
              rel="noreferrer"
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
            >
              <span>Training Syllabus</span>
              <ArrowSquareOut className="w-3.5 h-3.5" />
            </a>

            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-2 transition-colors shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          </>
        }
      />

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Qualified Credentials
            </p>
            <p className="text-2xl font-bold font-display text-emerald-400 mt-1 tabular-nums">
              {issuedCertificates.length}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">Active flight authorizations</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              In Training / Pinned
            </p>
            <p className="text-2xl font-bold font-display text-sky-400 mt-1 tabular-nums">
              {inTrainingItems.length}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">Not yet qualified — checkride pending</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0">
            <BookmarkSimple className="w-5 h-5 text-sky-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Certification XP Earned
            </p>
            <p className="text-2xl font-bold font-display text-amber-400 mt-1 tabular-nums">
              +{totalIssuedCertXp.toLocaleString()} XP
            </p>
            <p className="text-xs text-stone-400 mt-0.5">From issued credentials only</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Sparkle className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Certified Platforms
            </p>
            <p className="text-2xl font-bold font-display text-stone-100 mt-1 tabular-nums">
              {certifiedAirframes.length}{' '}
              {certifiedAirframes.length === 1 ? 'Airframe' : 'Airframes'}
            </p>
            <p className="text-xs text-stone-400 truncate max-w-[180px] mt-0.5">
              {certifiedAirframes.join(', ') || 'None'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center shrink-0">
            <AirplaneTilt className="w-5 h-5 text-stone-300" />
          </div>
        </div>
      </div>

      {/* Section 1: Qualified Certifications (Issued Only) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="font-display text-base font-bold text-stone-100 uppercase tracking-wide">
              Qualified Certifications
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-bold tabular-nums">
              {issuedCertificates.length}
            </span>
          </div>
        </div>

        {issuedCertificates.length === 0 ? (
          <div className="p-10 rounded-2xl bg-stone-900/85 border border-stone-800 text-center space-y-4">
            <Certificate className="w-10 h-10 text-stone-500 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-stone-100">
                No Qualified Certifications Recorded
              </h3>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                You do not have any issued qualifications yet. Complete flight checkrides with your squadron instructors to earn official certifications.
              </p>
            </div>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('qualifications_zone')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs shadow cursor-pointer"
              >
                <span>Explore Qualifications Zone</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {issuedCertificates.map((cert) => {
              const expandKey = `issued-${cert.id}`;
              const isExpanded = Boolean(expandedCertIds[expandKey]);
              const hasRequirements = cert.requirements && cert.requirements.length > 0;

              return (
                <div
                  key={cert.id}
                  id={`cert-card-${cert.id}`}
                  className={`p-6 rounded-2xl bg-stone-900/90 border transition-all space-y-4 shadow-xl ${
                    highlightedCertId === cert.id
                      ? 'border-amber-500 ring-2 ring-amber-500/50 shadow-amber-500/10'
                      : 'border-emerald-500/30 hover:border-emerald-500/50'
                  }`}
                >
                  <div
                    onClick={() => hasRequirements && toggleCert(expandKey)}
                    className={`flex flex-col lg:flex-row lg:items-center justify-between gap-4 select-none ${
                      hasRequirements ? 'cursor-pointer group' : ''
                    }`}
                  >
                    {/* Left: Certificate Crest & Core Identity */}
                    <div className="flex items-start gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-500/20 via-emerald-500/10 to-stone-950 border border-emerald-500/35 flex items-center justify-center shrink-0 shadow-inner group-hover:scale-105 transition-transform">
                        <ShieldCheck className="w-7 h-7 text-emerald-400" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded bg-stone-950 border border-stone-800 font-mono text-xs font-bold text-amber-300">
                            {cert.code}
                          </span>
                          <h2 className="font-display font-bold text-stone-100 text-lg group-hover:text-emerald-200 transition-colors">
                            {cert.name}
                          </h2>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                            <CheckCircle className="w-3 h-3 text-emerald-400" />
                            <span>QUALIFIED</span>
                          </span>
                        </div>

                        {/* Metadata badges */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-400">
                          {cert.airframe && (
                            <span className="inline-flex items-center gap-1.5 text-stone-300">
                              <AirplaneTilt className="w-3.5 h-3.5 text-amber-400" />
                              <span>{cert.airframe}</span>
                            </span>
                          )}

                          {cert.awardedRole && (
                            <span className="inline-flex items-center gap-1.5 text-stone-300 capitalize">
                              <UserCheck className="w-3.5 h-3.5 text-stone-400" />
                              <span>Role: {cert.awardedRole}</span>
                            </span>
                          )}

                          {cert.issuedAt && (
                            <span className="inline-flex items-center gap-1.5 text-stone-400">
                              <Calendar className="w-3.5 h-3.5 text-stone-500" />
                              <span>Issued {formatShortDate(cert.issuedAt)}</span>
                            </span>
                          )}

                          {cert.issuedBy && (
                            <span className="text-stone-400">
                              by <strong className="text-stone-300">{cert.issuedBy}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: XP Earned Badge & Expand/Collapse Toggle */}
                    <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
                      <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-xs font-bold shadow-sm">
                        +{cert.xpValue?.toLocaleString() || 0} XP
                      </span>

                      {hasRequirements && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCert(expandKey);
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-sm ${
                            isExpanded
                              ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                              : 'bg-stone-950/80 hover:bg-stone-800 border-stone-800 text-stone-400 hover:text-stone-200'
                          }`}
                          title={isExpanded ? 'Collapse syllabus benchmarks' : 'Expand syllabus benchmarks'}
                        >
                          <span className="text-xs hidden sm:inline">
                            {isExpanded ? 'Hide Syllabus' : 'View Syllabus'}
                          </span>
                          {isExpanded ? (
                            <CaretUp className="w-3.5 h-3.5 text-amber-400" />
                          ) : (
                            <CaretDown className="w-3.5 h-3.5 text-stone-400" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && hasRequirements && (
                    <div className="pt-3 border-t border-stone-800/80 space-y-3">
                      <p className="text-xs uppercase tracking-wider text-stone-400 font-semibold">
                        Recorded Benchmarks &amp; Skills:
                      </p>
                      <div className="grid grid-cols-1 gap-2.5">
                        {cert.requirements!.map((req, rIdx) => (
                          <div
                            key={rIdx}
                            className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800/80 space-y-2 text-xs"
                          >
                            <div className="flex items-center gap-2 font-semibold text-amber-300 text-xs">
                              <CheckCircle className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>{req.skill}</span>
                            </div>
                            {req.benchmarks && (
                              <div className="pl-5 pt-0.5 border-l-2 border-stone-800 ml-1.5">
                                <HtmlRenderer html={req.benchmarks} className="text-xs text-stone-300" />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: In Training & Pinned Qualifications (Explicitly Not Qualified) */}
      <section className="space-y-4 pt-4 border-t border-stone-800/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <GraduationCap className="w-4 h-4 text-sky-400" />
            <h2 className="font-display text-base font-bold text-stone-100 uppercase tracking-wide">
              In Training &amp; Pinned
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[11px] font-mono font-bold tabular-nums">
              {inTrainingItems.length}
            </span>
            <span className="text-xs text-stone-400">
              Not yet qualified — checkride &amp; instructor sign-off required
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('qualifications_zone')}
            className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Browse Qualifications</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {inTrainingItems.length === 0 ? (
          <div className="p-8 rounded-2xl bg-stone-900/60 border border-dashed border-stone-800 text-center space-y-3">
            <BookmarkSimple className="w-8 h-8 text-stone-500 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-stone-200">
                No Qualifications Pinned or In Training
              </h3>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                Sign up for training on a qualification in the Qualifications Zone to track syllabus hops you are practicing before your checkride.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => setActiveTab('qualifications_zone')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-display font-bold text-xs shadow cursor-pointer"
              >
                <span>Open Qualifications Zone</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {inTrainingItems.map((item) => {
              const expandKey = `training-${item.id}`;
              const isExpanded = Boolean(expandedCertIds[expandKey]);
              const hasRequirements = item.requirements && item.requirements.length > 0;

              return (
                <div
                  key={item.key}
                  id={`cert-card-${item.id}`}
                  className="p-6 rounded-2xl bg-sky-950/15 border border-dashed border-sky-500/35 hover:border-sky-500/60 transition-all space-y-4 shadow-lg"
                >
                  <div
                    onClick={() => hasRequirements && toggleCert(expandKey)}
                    className={`flex flex-col lg:flex-row lg:items-center justify-between gap-4 select-none ${
                      hasRequirements ? 'cursor-pointer group' : ''
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <div className="w-14 h-14 rounded-2xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center shrink-0">
                        <BookmarkSimple className="w-7 h-7 text-sky-400" weight="fill" />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded bg-stone-950 border border-sky-500/30 font-mono text-xs font-bold text-sky-300">
                            {item.code}
                          </span>
                          <h2 className="font-display font-bold text-stone-100 text-lg group-hover:text-sky-200 transition-colors">
                            {item.name}
                          </h2>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[11px] font-bold uppercase tracking-wider">
                            <BookmarkSimple className="w-3 h-3 text-sky-400" weight="fill" />
                            <span>IN TRAINING · NOT QUALIFIED</span>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-stone-400">
                          {item.airframe && (
                            <span className="inline-flex items-center gap-1.5 text-stone-300">
                              <AirplaneTilt className="w-3.5 h-3.5 text-sky-400" />
                              <span>{item.airframe}</span>
                            </span>
                          )}

                          {item.awardedRole && (
                            <span className="inline-flex items-center gap-1.5 text-stone-300 capitalize">
                              <UserCheck className="w-3.5 h-3.5 text-stone-400" />
                              <span>Role: {item.awardedRole}</span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1.5 text-sky-300/90">
                            <Calendar className="w-3.5 h-3.5 text-sky-400" />
                            <span>
                              {item.startedAt
                                ? `Started ${formatShortDate(item.startedAt)}`
                                : 'Pinned Goal'}
                            </span>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start lg:self-center">
                      <span className="px-3 py-1.5 rounded-xl bg-stone-950/90 border border-stone-800 text-stone-300 font-mono text-xs font-semibold">
                        Target: +{item.xpValue.toLocaleString()} XP
                      </span>

                      <button
                        type="button"
                        disabled={unpinningKey === item.key}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleUnpinTrainingItem(item);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-red-500/15 border border-stone-800 hover:border-red-500/40 text-stone-300 hover:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 cursor-pointer"
                        title="Remove from In Training list"
                      >
                        <Trash className="w-3.5 h-3.5" />
                        <span>{unpinningKey === item.key ? 'Removing...' : 'Unpin'}</span>
                      </button>

                      {hasRequirements && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleCert(expandKey);
                          }}
                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all shadow-sm ${
                            isExpanded
                              ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                              : 'bg-stone-950/80 hover:bg-stone-800 border-stone-800 text-stone-400 hover:text-stone-200'
                          }`}
                        >
                          <span className="text-xs hidden sm:inline">
                            {isExpanded ? 'Hide Syllabus' : 'View Syllabus'}
                          </span>
                          {isExpanded ? (
                            <CaretUp className="w-3.5 h-3.5 text-sky-400" />
                          ) : (
                            <CaretDown className="w-3.5 h-3.5 text-stone-400" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && hasRequirements && (
                    <div className="pt-3 border-t border-sky-500/20 space-y-3">
                      <p className="text-xs uppercase tracking-wider text-sky-300/90 font-semibold">
                        Required Syllabus Hops &amp; Benchmarks:
                      </p>
                      <div className="grid grid-cols-1 gap-2.5">
                        {item.requirements.map((req, rIdx) => (
                          <div
                            key={rIdx}
                            className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800/80 space-y-2 text-xs"
                          >
                            <div className="flex items-center gap-2 font-semibold text-sky-300 text-xs">
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 font-mono text-[10px]">
                                {String(rIdx + 1).padStart(2, '0')}
                              </span>
                              <span>{req.skill}</span>
                            </div>
                            {req.benchmarks && (
                              <div className="pl-5 pt-0.5 border-l-2 border-stone-800 ml-1.5">
                                <HtmlRenderer html={req.benchmarks} className="text-xs text-stone-300" />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
