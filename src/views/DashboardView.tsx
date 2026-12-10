import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneInFlight,
  AirplaneTilt,
  ArrowCircleUp,
  ArrowRight,
  ArrowSquareOut,
  ArrowsClockwise,
  Certificate,
  CheckCircle,
  DownloadSimple,
  Folder,
  Medal,
  Package,
  PaintBrush,
  ShieldCheck,
  Sparkle,
  SquaresFour,
  Users,
  Warning,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { PageHeader } from '../components/PageHeader';
import { PersonalFlightRecordSection } from '../components/PersonalFlightRecordSection';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { GTFO_GRADE_META } from '../data/portalData';
import { fetchStatisticsOverview } from '../services/statisticsService';
import { MemberGradeLevel, StatisticsOverviewResponse } from '../types';
import { partitionMemberCertificates } from '../utils/qualifications';

export const DashboardView: React.FC = () => {
  const {
    manifest,
    installedAssets,
    outdatedAssets,
    missingRequiredAssets,
    effectiveTier,
    memberProfile,
    isPortalLive,
    syncMemberPortal,
    syncManifest,
    setActiveTab,
    updateAllOutdated,
    installAllRequiredForUser,
    dcsEnv,
    settings,
    userSession,
    dcsNicknameInfo,
    expectedDcsNickname,
    isNicknameMatching,
    updateDcsNickname,
  } = useApp();

  const [isSyncingPortal, setIsSyncingPortal] = useState(false);
  const [flightStatsOverview, setFlightStatsOverview] =
    useState<StatisticsOverviewResponse | null>(null);
  const [isLoadingFlightStats, setIsLoadingFlightStats] = useState(true);
  const [flightStatsError, setFlightStatsError] = useState<string | null>(null);

  const loadPersonalFlightStats = useCallback(async () => {
    setIsLoadingFlightStats(true);
    setFlightStatsError(null);
    try {
      const res = await fetchStatisticsOverview(
        settings.memberPortalApiUrl,
        { discordId: userSession?.id || memberProfile.discordId },
        userSession?.accessToken
      );
      setFlightStatsOverview(res);
    } catch (err) {
      setFlightStatsError(
        err instanceof Error ? err.message : 'Unable to load personal flight telemetry.'
      );
    } finally {
      setIsLoadingFlightStats(false);
    }
  }, [
    memberProfile.discordId,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
    userSession?.id,
  ]);

  useEffect(() => {
    loadPersonalFlightStats();
  }, [loadPersonalFlightStats]);

  const airframes = memberProfile.qualifiedAirframes || [];
  const qualifiedOnlyAirframes = airframes.filter(
    (a) => (a.status || 'qualified').toLowerCase() !== 'in_training'
  );
  const primaryAirframe =
    qualifiedOnlyAirframes.find((a) => a.isPrimary) ||
    airframes.find((a) => a.isPrimary) ||
    qualifiedOnlyAirframes[0] ||
    airframes[0] ||
    null;
  const assignedDisplayAirframe =
    primaryAirframe?.name || memberProfile.squadronAssignment?.primaryAirframe || '';
  const { issued: certificates, inTraining: inTrainingCertificates } = partitionMemberCertificates(
    memberProfile.certificates
  );
  const awards = memberProfile.awards || [];
  const totalCertXp = certificates.reduce((sum, c) => sum + (c.xpValue || 0), 0);
  const totalAwardXp = awards.reduce((sum, a) => sum + (a.xpValue || 0), 0);
  const installedCount = Object.keys(installedAssets).length;

  const handlePortalRefresh = async () => {
    setIsSyncingPortal(true);
    try {
      await Promise.all([syncMemberPortal(), syncManifest(), loadPersonalFlightStats()]);
    } finally {
      setIsSyncingPortal(false);
    }
  };

  const gradeList = Object.keys(GTFO_GRADE_META) as MemberGradeLevel[];
  const currentGradeIdx = gradeList.indexOf(memberProfile.grade);
  const currentGradeMeta = GTFO_GRADE_META[memberProfile.grade] || GTFO_GRADE_META.G1;

  const xpProgressPercent = (() => {
    if (!memberProfile.nextGrade) return 100;
    if (typeof memberProfile.gradePercentage === 'number' && memberProfile.gradePercentage > 0) {
      return Math.min(100, Math.max(4, memberProfile.gradePercentage));
    }
    if (typeof memberProfile.tierPercentage === 'number' && memberProfile.tierPercentage > 0) {
      return Math.min(100, Math.max(4, memberProfile.tierPercentage));
    }
    const nextCeiling = memberProfile.nextGrade.xpRequired || 1;
    return Math.min(100, Math.max(4, ((memberProfile.xp || 0) / nextCeiling) * 100));
  })();

  const avatarSrc = memberProfile.avatarUrl || userSession?.avatarUrl || null;
  const fallbackAvatarSrc =
    userSession?.avatarUrl && userSession.avatarUrl !== avatarSrc
      ? userSession.avatarUrl
      : null;

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Member Dossier breadcrumb"
        breadcrumbs={[
          { label: 'Your Dossier', icon: <SquaresFour className="w-3.5 h-3.5" /> },
          {
            label: 'Overview',
            icon: <SquaresFour className="w-3.5 h-3.5" />,
            badge: memberProfile.grade,
          },
        ]}
        title="Member Dossier"
        subtitle="Pilot identity, grade progression, squadron assignment, and mission readiness."
        actions={
          <>
            <button
              onClick={handlePortalRefresh}
              disabled={isSyncingPortal}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isSyncingPortal ? 'animate-spin' : ''}`}
              />
              <span>Sync Portal</span>
            </button>

            <a
              href={STATIC_CONFIG.kbUrl}
              target="_blank"
              rel="noreferrer"
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-all"
            >
              <span>Knowledge Base</span>
              <ArrowSquareOut className="w-3.5 h-3.5" />
            </a>
          </>
        }
      />

      {/* MEMBER DOSSIER HERO CARD (KB Theme) */}
      <div className="relative rounded-2xl overflow-hidden border border-stone-800 bg-stone-900/90 shadow-2xl">
        {/* Decorative KB Amber/Red Glows */}
        <div className="absolute -top-28 -left-24 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-28 -right-24 w-96 h-96 rounded-full bg-red-500/10 blur-3xl pointer-events-none" />

        {/* Main Dossier Body: 3 Columns (Pilot Identity & Tier | Grade Progression | Squadron Assignment) */}
        <div className="relative z-10 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Column 1: Pilot Identity & Membership Status (4 cols) */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {memberProfile.isCouncilMember && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/25 border border-amber-500/50 text-amber-300 text-[11px] font-bold uppercase tracking-wider shrink-0">
                    <Sparkle className="w-3 h-3 text-amber-300" />
                    Council Member
                  </span>
                )}
                {memberProfile.isSquadronLeader && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider shrink-0">
                    Squadron Leadership
                  </span>
                )}
                {effectiveTier === 'core' ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider shrink-0">
                    CORE Member
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-bold uppercase tracking-wider shrink-0">
                    Community Member
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-4">
              <AvatarImage
                src={avatarSrc}
                fallbackSrc={fallbackAvatarSrc}
                alt={memberProfile.callsign}
                className="w-16 h-16 rounded-xl object-cover border-2 border-amber-500/50 shadow-lg shrink-0"
                fallback={
                  <div className="w-16 h-16 rounded-xl bg-stone-900 border-2 border-amber-500/50 flex items-center justify-center font-display font-bold text-xl text-amber-400 shrink-0">
                    {memberProfile.callsign.slice(0, 2).toUpperCase()}
                  </div>
                }
              />

              <div className="min-w-0 flex-1 space-y-0.5">
                <h1 className="font-display text-2xl font-bold bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent truncate">
                  {memberProfile.callsign}
                </h1>
                {memberProfile.adminPosition ? (
                  <div className="text-xs font-semibold text-amber-300 truncate">
                    {memberProfile.adminPosition}
                  </div>
                ) : (
                  <div className="text-xs text-amber-400 truncate">
                    {memberProfile.position}
                  </div>
                )}
                <div className="text-xs text-stone-400 truncate">
                  {memberProfile.adminPositions && memberProfile.adminPositions.length > 1
                    ? `${memberProfile.adminPositions.filter((p) => p !== memberProfile.adminPosition)[0]}`
                    : ''}
                </div>

                <div className="flex items-center gap-1.5 pt-1 text-xs">
                  <span className="text-stone-400">DCS Tag:</span>
                  <span
                    className={`font-mono font-semibold truncate max-w-[120px] ${
                      isNicknameMatching ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                    title={dcsNicknameInfo?.currentNickname || expectedDcsNickname}
                  >
                    {dcsNicknameInfo?.currentNickname || expectedDcsNickname}
                  </span>
                  {isNicknameMatching ? (
                    <span title="DCS slot #1 matches GTFO tag" className="inline-flex">
                      <CheckCircle className="w-3 h-3 text-emerald-400 shrink-0" />
                    </span>
                  ) : (
                    <button
                      onClick={() => updateDcsNickname(expectedDcsNickname)}
                      className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 transition-colors shrink-0"
                      title="Set DCS Nickname in nicknames.lua slot #1"
                    >
                      Fix Tag
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between text-xs">
              <span className="text-stone-400">
                Time Served:{' '}
                <strong className="text-stone-200 tabular-nums">
                  {memberProfile.timeServedLabel || `${memberProfile.timeServedMonths} mo`}
                </strong>
              </span>
              <span
                className="text-stone-400 flex items-center gap-1.5 cursor-help"
                title={memberProfile.dcsUcid ? `DCS UCID: ${memberProfile.dcsUcid}` : 'DCS UCID unlinked'}
              >
                {memberProfile.dcsUcid ? (
                  <>
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-sm shadow-emerald-400/50" />
                    <span className="text-stone-300">DCS Server Bot Linked</span>
                  </>
                ) : (
                  <span>Enlisted {memberProfile.joinedAt}</span>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-stone-800/60">
              <button
                onClick={() => setActiveTab('airframes')}
                className="px-2 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium tabular-nums text-stone-300 flex items-center gap-1 transition-colors hover:text-amber-300"
                title="View Airframes"
              >
                <AirplaneTilt className="w-3 h-3 text-amber-400" />
                <span>{airframes.length} Airframe{airframes.length === 1 ? '' : 's'}</span>
              </button>
              <button
                onClick={() => setActiveTab('qualifications')}
                className="px-2 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium tabular-nums text-stone-300 flex items-center gap-1 transition-colors hover:text-amber-300"
                title="View Combat Qualifications"
              >
                <Certificate className="w-3 h-3 text-amber-400" />
                <span>{certificates.length} Cert{certificates.length === 1 ? '' : 's'}</span>
              </button>
              <button
                onClick={() => setActiveTab('awards')}
                className="px-2 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-800 text-[11px] font-medium tabular-nums text-stone-300 flex items-center gap-1 transition-colors hover:text-amber-300"
                title="View Awards & Ribbons"
              >
                <Medal className="w-3 h-3 text-amber-400" />
                <span>{awards.length} Medal{awards.length === 1 ? '' : 's'}</span>
              </button>
            </div>
          </div>

          {/* Column 2: Official KB Grade Card (G0 - G11) (4 cols) */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Medal className="w-4 h-4" />
                <span>Service Grade &amp; Seniority</span>
              </span>
              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] font-mono text-amber-300 font-bold shrink-0">
                {memberProfile.grade}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-800 p-2 flex items-center justify-center shrink-0 shadow-inner">
                <img
                  src={memberProfile.gradeIconUrl || currentGradeMeta.iconUrl}
                  alt={memberProfile.gradeTitle}
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="font-display text-xl font-bold text-stone-100">
                  {memberProfile.gradeTitle}
                </div>
                <div className="text-xs font-mono text-amber-400">
                  {(memberProfile.xp || 0).toLocaleString()} XP Earned
                </div>
                {/* <p className="text-xs text-stone-400 truncate">
                  {memberProfile.nextGrade && typeof memberProfile.remainingXp === 'number'
                    ? `${memberProfile.remainingXp.toLocaleString()} XP remaining to ${
                        memberProfile.nextGrade.grade
                      }`
                    : currentGradeMeta.notes}
                </p> */}
              </div>
            </div>

            <div className="space-y-1.5 pt-2.5 border-t border-stone-800/80">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-stone-400">
                  Current: <strong className="text-stone-200 font-mono">{memberProfile.grade}</strong>
                </span>
                <span className="text-stone-400">
                  {memberProfile.nextGrade ? (
                    <>
                      Next:{' '}
                      <strong className="text-amber-400 font-mono">
                        {memberProfile.nextGrade.grade} (
                        {memberProfile.nextGrade.xpRequired.toLocaleString()} XP)
                      </strong>{' '}
                      <span className="text-stone-300">
                        &bull; {Math.round(xpProgressPercent)}%
                      </span>
                    </>
                  ) : (
                    <strong className="text-amber-400">Maximum Grade Achieved (G11)</strong>
                  )}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-stone-900 overflow-hidden border border-stone-800">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full transition-all duration-300"
                  style={{
                    width: `${xpProgressPercent}%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Column 3: Squadron Assignment Card (4 cols) */}
          <div className="lg:col-span-4 flex flex-col justify-between p-5 rounded-xl bg-stone-950/75 border border-stone-800/90 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Users className="w-4 h-4" />
                <span>Squadron Assignment</span>
              </span>
              {memberProfile.squadronAssignment ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono font-bold uppercase shrink-0">
                  {memberProfile.squadronAssignment.code}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-400 text-[11px] font-semibold uppercase shrink-0">
                  UNASSIGNED
                </span>
              )}
            </div>

            {memberProfile.squadronAssignment ? (
              <>
                <div className="flex items-center gap-4">
                  <img
                    src={memberProfile.squadronAssignment.emblemUrl}
                    alt={memberProfile.squadronAssignment.name}
                    onError={(e) => {
                      const target = e.currentTarget;
                      if (target.src !== 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png') {
                        target.src = 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png';
                      }
                    }}
                    className="w-16 h-16 rounded-xl object-contain bg-stone-900 p-1.5 border border-stone-800 shrink-0"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="font-display text-lg font-bold text-stone-100 truncate">
                      {memberProfile.squadronAssignment.name}
                    </div>
                    {memberProfile.squadronAssignment.nickname && (
                      <div className="text-xs text-amber-400 font-semibold truncate">
                        &quot;{memberProfile.squadronAssignment.nickname}&quot;
                      </div>
                    )}
                    {(assignedDisplayAirframe ||
                      memberProfile.squadronAssignment.radioCallsign) && (
                      <div className="text-xs text-stone-400 truncate">
                        {assignedDisplayAirframe}
                        {assignedDisplayAirframe &&
                        memberProfile.squadronAssignment.radioCallsign
                          ? ' • '
                          : ''}
                        {memberProfile.squadronAssignment.radioCallsign && (
                          <span className="text-stone-200 font-mono">
                            {memberProfile.squadronAssignment.radioCallsign}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between text-xs">
                  <span className="text-stone-400">
                    Billet: <strong className="text-stone-200">{memberProfile.position}</strong>
                  </span>
                  <span className="text-stone-400">
                    Flight ID:{' '}
                    <strong className="text-amber-400 font-mono">
                      {memberProfile.flightIdentifier
                        ? `${memberProfile.flightIdentifier}`
                        : memberProfile.position}
                    </strong>
                  </span>
                </div>
              </>
            ) : (
              <>
                <div className="p-3.5 rounded-xl bg-stone-900/60 border border-stone-800/80 text-xs text-stone-400 space-y-1.5">
                  <div className="flex items-center gap-2 text-stone-200 font-display font-semibold">
                    <AirplaneTilt className="w-4 h-4 text-amber-400" />
                    <span>General Community Aviation Wing</span>
                  </div>
                  <p className="leading-relaxed">
                    Flying as a Community Member without a fixed CORE squadron billet.
                  </p>
                </div>
                <div className="pt-2.5 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-400">
                  <span>Status: Community Wing</span>
                  <span className="text-amber-400">Unassigned</span>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Bottom Quick Action Strip */}
        <div className="relative z-10 px-6 py-4 bg-stone-950/90 border-t border-stone-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {missingRequiredAssets.length > 0 && (
              <button
                onClick={installAllRequiredForUser}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-2 transition-colors shadow"
              >
                <DownloadSimple className="w-4 h-4" />
                <span>Deploy {missingRequiredAssets.length} Required Package(s)</span>
              </button>
            )}
            <button
              onClick={() => setActiveTab('liveries')}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-2 transition-colors shadow"
            >
              <PaintBrush className="w-4 h-4" />
              <span>Airframe Liveries</span>
            </button>
            <button
              onClick={() => setActiveTab('mods')}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-semibold text-xs flex items-center gap-2 transition-colors"
            >
              <Package className="w-4 h-4 text-amber-400" />
              <span>Mods</span>
            </button>
            <button
              onClick={() => setActiveTab('library')}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-semibold text-xs flex items-center gap-2 transition-colors"
            >
              <Folder className="w-4 h-4 text-amber-400" />
              <span>Installed Library ({installedCount})</span>
            </button>
          </div>

          {outdatedAssets.length > 0 && (
            <button
              onClick={updateAllOutdated}
              className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-300 font-bold text-xs flex items-center gap-1.5"
            >
              <ArrowCircleUp className="w-4 h-4" />
              <span>Update {outdatedAssets.length} Outdated Package(s)</span>
            </button>
          )}
        </div>
      </div>

      {/* PERSONAL FLIGHT RECORD (DCSServerBot Telemetry) */}
      <PersonalFlightRecordSection
        title="Your Flight Record"
        subtitle="Personal DCSServerBot flight telemetry & operational sortie attendance across all GTFO servers"
        personal={flightStatsOverview?.personal ?? null}
        dcsAvailable={flightStatsOverview?.dcs_available ?? true}
        isLoading={isLoadingFlightStats && !flightStatsOverview}
        errorMessage={flightStatsError}
        variant="compact"
        headerAction={
          <button
            type="button"
            onClick={() => setActiveTab('flight_log')}
            className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-xs font-semibold text-amber-400 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Open Flight Log</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        }
      />

      {/* DOSSIER SUB-PAGES SHOWCASE STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Flight Log Card */}
        <div
          onClick={() => setActiveTab('flight_log')}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-sky-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg hover:shadow-sky-500/5"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <AirplaneInFlight className="w-5 h-5 text-sky-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-sky-300 transition-colors truncate">
                  Flight Log
                </h3>
                <p className="text-xs text-stone-400 truncate">
                  Personal Flight Telemetry
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-sky-300 font-mono text-xs font-bold shrink-0">
              {(flightStatsOverview?.personal?.flight_hours ?? 0).toLocaleString()}h
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span className="tabular-nums">
              {(flightStatsOverview?.personal?.takeoffs ?? 0).toLocaleString()} TO /{' '}
              {(flightStatsOverview?.personal?.landings ?? 0).toLocaleString()} LDG
            </span>
            <span className="text-sky-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1 font-semibold">
              View Flight Log <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
        {/* Airframes Card */}
        <div
          onClick={() => setActiveTab('airframes')}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg hover:shadow-amber-500/5"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <AirplaneTilt className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-400 transition-colors truncate">
                  Airframes
                </h3>
                <p className="text-xs text-stone-400 truncate">
                  {primaryAirframe?.name || 'Airframe Ratings'}
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-xs font-bold shrink-0">
              {airframes.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span>{airframes.filter((a) => a.isInstructor).length > 0 ? 'Instructor Rated' : 'Standard Pilot'}</span>
            <span className="text-amber-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1 font-semibold">
              View Airframes <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* Certifications Card */}
        <div
          onClick={() => setActiveTab('qualifications')}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg hover:shadow-amber-500/5"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Certificate className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-400 transition-colors truncate">
                  Certifications
                </h3>
                <p className="text-xs text-stone-400 truncate">
                  Earned Flight Credentials
                  {inTrainingCertificates.length > 0
                    ? ` • ${inTrainingCertificates.length} in training`
                    : ''}
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-xs font-bold shrink-0">
              {certificates.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span className="tabular-nums">+{totalCertXp.toLocaleString()} XP Earned</span>
            <span className="text-amber-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1 font-semibold">
              View Certificates <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>

        {/* Awards Card */}
        <div
          onClick={() => setActiveTab('awards')}
          className="p-5 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-amber-500/50 cursor-pointer transition-all flex flex-col justify-between space-y-3 group shadow-lg hover:shadow-amber-500/5"
        >
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                <Medal className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display font-bold text-stone-100 text-base group-hover:text-amber-400 transition-colors truncate">
                  Awards &amp; Ribbons
                </h3>
                <p className="text-xs text-stone-400 truncate">
                  Campaigns &amp; Medals
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-amber-300 font-mono text-xs font-bold shrink-0">
              {awards.length}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs text-stone-400 pt-2.5 border-t border-stone-800/80">
            <span className="tabular-nums">+{totalAwardXp.toLocaleString()} XP Bonus</span>
            <span className="text-amber-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1 font-semibold">
              Ribbon Rack <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
