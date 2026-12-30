import React, { useCallback, useEffect, useState } from 'react';
import {
  AirplaneTilt,
  ArrowSquareOut,
  CheckCircle,
  Clock,
  Crosshair,
  DiscordLogo,
  DownloadSimple,
  FilePdf,
  GraduationCap,
  MapTrifold,
  Radio,
  Target,
  WarningCircle,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import {
  fetchUpcomingCheckins,
  submitSortieCheckIn,
} from '../services/calendarService';
import {
  downloadFlightPlanDtc,
  downloadFlightPlanJf17Airspace,
  getFlightPlanPdfUrl,
} from '../services/flightPlanService';
import { generateAndOpenClientKneeboardPdf } from '../services/kneeboardRenderService';
import { getStoredPdfExportTheme } from '../services/pdfKneeboardService';
import { isTauriRuntime, openExternalUrl } from '../services/tauriBridge';
import {
  UpcomingCheckInFlightPlan,
  UpcomingSortieCheckInItem,
} from '../types';

function formatCountdownLabel(scheduledIso: string, nowMs: number): string {
  const targetMs = new Date(scheduledIso).getTime();
  if (Number.isNaN(targetMs)) return 'Scheduled Soon';
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) {
    const pastMin = Math.abs(Math.floor(diffSec / 60));
    return pastMin <= 2 ? 'Briefing Now' : `Started ${pastMin}m ago`;
  }
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (hours >= 1) {
    return `T-${hours}h ${mins}m`;
  }
  return `Starts in ${Math.max(1, mins)}m`;
}

function formatLocalKickoff(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'TBD';
  return d.toLocaleString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function triggerBrowserTextDownload(fileName: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const SortieCheckInBanner: React.FC = () => {
  const {
    settings,
    userSession,
    addLog,
    addNotification,
    setActiveTab,
    setSelectedCalendarEventUid,
    setSelectedFlightPlanId,
    openCampaignMissionModal,
    saveDtcCartridgeDirect,
    saveJf17AirspaceDirect,
    openPdfKneeboardViewer,
  } = useApp();

  const [checkins, setCheckins] = useState<UpcomingSortieCheckInItem[]>([]);
  const [submittingUid, setSubmittingUid] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [dtcStatusByPlan, setDtcStatusByPlan] = useState<
    Record<number, 'loading' | 'done' | 'error'>
  >({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const loadCheckins = useCallback(async () => {
    if (!userSession?.hasPortalToken && !userSession?.id) return;
    try {
      const res = await fetchUpcomingCheckins(
        settings.memberPortalApiUrl,
        userSession?.accessToken
      );
      if (Array.isArray(res.checkins)) {
        setCheckins(res.checkins);
      }
    } catch (err) {
      console.warn('SortieCheckInBanner fetchUpcomingCheckins error:', err);
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.hasPortalToken, userSession?.id]);

  useEffect(() => {
    void loadCheckins();
    const pollTimer = window.setInterval(() => {
      void loadCheckins();
    }, 60_000);
    return () => window.clearInterval(pollTimer);
  }, [loadCheckins]);

  useEffect(() => {
    if (checkins.length === 0) return;
    const tickTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(tickTimer);
  }, [checkins.length]);

  const handleCheckIn = async (item: UpcomingSortieCheckInItem) => {
    setSubmittingUid(item.uid);
    setActionErrors((prev) => {
      const copy = { ...prev };
      delete copy[item.uid];
      return copy;
    });

    try {
      const res = await submitSortieCheckIn(
        settings.memberPortalApiUrl,
        item.type,
        item.event_id,
        userSession?.accessToken
      );
      if (res.checkin) {
        setCheckins((prev) =>
          prev.map((c) => (c.uid === item.uid ? res.checkin! : c))
        );
      } else {
        await loadCheckins();
      }
      addLog('success', 'PORTAL', `Checked in for sortie: ${item.title}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete check-in.';
      setActionErrors((prev) => ({ ...prev, [item.uid]: msg }));
    } finally {
      setSubmittingUid(null);
    }
  };

  const handleInstallDtc = async (plan: UpcomingCheckInFlightPlan) => {
    setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'loading' }));
    try {
      const res = await downloadFlightPlanDtc(
        settings.memberPortalApiUrl,
        plan.dtc_url || plan.identifier || plan.id,
        userSession?.accessToken
      );
      const dtcContent =
        res.rawText || (res.data ? JSON.stringify(res.data, null, 2) : '');
      if (!res.success || !dtcContent) {
        throw new Error(res.error || 'Empty DTC response from portal.');
      }

      const rawBaseName = plan.callsign || plan.name || plan.identifier || `FP_${plan.id}`;
      const fileName = `${rawBaseName.replace(/[^a-zA-Z0-9_-]/g, '_')}.dtc`;

      if (isTauriRuntime()) {
        const installedPath = await saveDtcCartridgeDirect(fileName, dtcContent, 'DTC');
        addNotification({
          title: 'DTC Installed for Sortie',
          message: `Saved ${fileName} to ${installedPath}`,
          category: 'flight_plan',
          actionTab: 'atc',
          actionFlightPlanId: plan.id,
        });
      } else {
        triggerBrowserTextDownload(fileName, dtcContent);
      }

      setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'done' }));
      window.setTimeout(() => {
        setDtcStatusByPlan((prev) => {
          const next = { ...prev };
          delete next[plan.id];
          return next;
        });
      }, 3500);
    } catch (err) {
      addLog(
        'error',
        'ATC',
        `Failed installing DTC for ${plan.name}: ${err instanceof Error ? err.message : String(err)}`
      );
      setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'error' }));
    }
  };

  const handleInstallJf17Airspace = async (plan: UpcomingCheckInFlightPlan) => {
    setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'loading' }));
    try {
      const res = await downloadFlightPlanJf17Airspace(
        settings.memberPortalApiUrl,
        plan.custom_airspace_url || plan.identifier || plan.id,
        { campaign: { theatre: plan.theatre || undefined } } as any,
        userSession?.accessToken
      );
      if (!res.success || !res.content) {
        throw new Error(res.error || 'Failed to download JF-17 airspace.');
      }

      if (isTauriRuntime()) {
        await saveJf17AirspaceDirect(res.fileName, res.content);
      } else {
        triggerBrowserTextDownload(res.fileName, res.content);
      }
      setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'done' }));
    } catch (err) {
      addLog(
        'error',
        'ATC',
        `Failed installing JF-17 Airspace: ${err instanceof Error ? err.message : String(err)}`
      );
      setDtcStatusByPlan((prev) => ({ ...prev, [plan.id]: 'error' }));
    }
  };

  if (checkins.length === 0) return null;

  return (
    <div className="space-y-3">
      {checkins.map((item) => {
        const isCheckedIn = item.is_checked_in;
        const isCampaign = item.type === 'campaign';
        const isSubmitting = submittingUid === item.uid;
        const countdown = formatCountdownLabel(item.scheduled_at, nowMs);
        const briefing = item.mission_assets?.briefing;
        const flightPlans = item.mission_assets?.flight_plans || [];
        const errorMsg = actionErrors[item.uid];

        return (
          <div
            key={item.uid}
            className={`relative rounded-2xl p-4 sm:p-5 border shadow-xl transition-all space-y-4 ${
              isCheckedIn
                ? 'bg-gradient-to-r from-emerald-500/15 via-stone-900/95 to-stone-900/90 border-emerald-500/45'
                : 'bg-gradient-to-r from-amber-500/20 via-stone-900/95 to-stone-900/90 border-amber-500/50'
            }`}
          >
            {/* Top Row: Alert Status, Sortie Title, RSVP Chip & Check-In CTA */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                    isCheckedIn
                      ? 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300'
                      : 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                  }`}
                >
                  {isCampaign ? (
                    <Crosshair className="w-6 h-6" weight="duotone" />
                  ) : (
                    <GraduationCap className="w-6 h-6" weight="duotone" />
                  )}
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                        isCheckedIn
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {!isCheckedIn && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      )}
                      <span>
                        {isCheckedIn ? 'Checked In ✓' : '24h Pre-Sortie Check-In'}
                      </span>
                    </span>

                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                        isCampaign
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                      }`}
                    >
                      {isCampaign ? 'OP' : 'TRG'}
                    </span>

                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-950/90 border border-stone-800 text-[11px] font-mono font-bold text-stone-200 tabular-nums">
                      <Clock className="w-3 h-3 text-amber-400" />
                      <span>{countdown}</span>
                    </span>
                  </div>

                  <h3 className="font-display font-bold text-base sm:text-lg text-stone-100 leading-snug">
                    {item.title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-300">
                    <span className="font-mono text-stone-300">
                      {formatLocalKickoff(item.scheduled_at)}
                    </span>
                    {item.subtitle && (
                      <span className="text-stone-400">{item.subtitle}</span>
                    )}
                    {item.rsvp.callsign && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-950/80 border border-stone-800 font-mono text-[11px] text-amber-300">
                        <Radio className="w-3 h-3" />
                        <span>{item.rsvp.callsign}</span>
                      </span>
                    )}
                    {(item.rsvp.airframe_name || item.rsvp.role_label) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-950/80 border border-stone-800 text-[11px] text-stone-200">
                        <AirplaneTilt className="w-3 h-3 text-sky-400" />
                        <span>
                          {item.rsvp.airframe_abbreviation ||
                            item.rsvp.airframe_name ||
                            item.rsvp.role_label}
                          {item.rsvp.squadron_abbreviation
                            ? ` • ${item.rsvp.squadron_abbreviation}`
                            : ''}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Check-In Button / Confirmed State */}
              <div className="flex items-center gap-2 shrink-0 self-start lg:self-center">
                {isCheckedIn ? (
                  <div className="px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/45 text-emerald-200 text-xs font-bold flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-emerald-400" weight="fill" />
                    <span>
                      Checked In ✓
                      {item.checked_in_at
                        ? ` (${new Date(item.checked_in_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })})`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void handleCheckIn(item)}
                    className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-2 transition-all shadow-lg shadow-amber-500/25 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle className="w-4 h-4" weight="bold" />
                    <span>{isSubmitting ? 'Checking In...' : 'Check In Now'}</span>
                  </button>
                )}
              </div>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200 flex items-center gap-2">
                <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Tailored Mission Resources Strip */}
            <div className="pt-3 border-t border-stone-800/80 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 mr-1">
                  Mission Resources:
                </span>

                <button
                  type="button"
                  onClick={() => {
                    if (
                      isCampaign &&
                      briefing?.mission_id
                    ) {
                      openCampaignMissionModal(
                        briefing.campaign_id ?? null,
                        briefing.mission_id,
                        'overview'
                      );
                    } else {
                      setSelectedCalendarEventUid(item.uid);
                      setActiveTab('calendar');
                    }
                  }}
                  className="px-3 py-1.5 rounded-xl bg-stone-950/90 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-stone-200 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Target className="w-3.5 h-3.5 text-amber-400" />
                  <span>Mission Data &amp; Briefing</span>
                </button>

                {briefing?.discord_thread_url && (
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(briefing.discord_thread_url!)}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <DiscordLogo className="w-3.5 h-3.5" />
                    <span>Briefing Thread</span>
                    <ArrowSquareOut className="w-3 h-3" />
                  </button>
                )}

                {flightPlans.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('atc')}
                    className="px-3 py-1.5 rounded-xl bg-stone-950/90 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <MapTrifold className="w-3.5 h-3.5 text-sky-400" />
                    <span>Open Flight Plans</span>
                  </button>
                )}
              </div>

              {/* Tailored Flight Plans & DTC Actions */}
              {flightPlans.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {flightPlans.map((plan) => {
                    const dtcState = dtcStatusByPlan[plan.id];
                    return (
                      <div
                        key={plan.id}
                        className="p-2.5 rounded-xl bg-stone-950/85 border border-stone-800/90 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-xs text-stone-100 truncate">
                              {plan.callsign || plan.name}
                            </span>
                            {plan.airframe_abbreviation && (
                              <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 text-[10px] font-medium text-amber-300">
                                {plan.airframe_abbreviation}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-[10px] font-semibold uppercase text-sky-300">
                              {plan.match_reason}
                            </span>
                          </div>
                          {(plan.departure_airfield || plan.destination_airfield) && (
                            <p className="text-[11px] text-stone-400 truncate mt-0.5">
                              {plan.departure_airfield || 'DEP'} &rarr;{' '}
                              {plan.destination_airfield || 'ARR'}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedFlightPlanId(plan.id);
                              setActiveTab('atc');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-medium text-stone-200 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                            title="Open Flight Plan in ATC"
                          >
                            <MapTrifold className="w-3.5 h-3.5 text-sky-400" />
                            <span>Plan</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const fileName = `${plan.identifier || plan.id}.pdf`;
                              void generateAndOpenClientKneeboardPdf({
                                baseUrl: settings.memberPortalApiUrl,
                                planId: plan.identifier || plan.id,
                                fileName,
                                theme: getStoredPdfExportTheme(),
                                token: userSession?.accessToken,
                                viewerPath: settings.pdfViewerPath,
                              }).catch(() =>
                                openPdfKneeboardViewer(
                                  plan.pdf_url ||
                                    getFlightPlanPdfUrl(
                                      settings.memberPortalApiUrl,
                                      plan.identifier || plan.id
                                    ),
                                  fileName
                                )
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-medium text-stone-200 hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                            title="Open PDF Flight Plan / Kneeboard"
                          >
                            <FilePdf className="w-3.5 h-3.5 text-rose-400" />
                            <span>PDF</span>
                          </button>

                          {plan.is_dtc_compatible && (
                            <button
                              type="button"
                              disabled={dtcState === 'loading'}
                              onClick={() => void handleInstallDtc(plan)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                dtcState === 'done'
                                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                  : dtcState === 'error'
                                    ? 'bg-red-500/20 border-red-500/40 text-red-300'
                                    : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
                              }`}
                              title={
                                isTauriRuntime()
                                  ? 'Install DTC directly into DCS Saved Games'
                                  : 'Download .dtc file'
                              }
                            >
                              <DownloadSimple className="w-3.5 h-3.5" />
                              <span>
                                {dtcState === 'loading'
                                  ? isTauriRuntime()
                                    ? 'Installing...'
                                    : 'Downloading...'
                                  : dtcState === 'done'
                                    ? isTauriRuntime()
                                      ? 'DTC Installed ✓'
                                      : 'DTC Downloaded ✓'
                                    : dtcState === 'error'
                                      ? 'Retry DTC'
                                      : isTauriRuntime()
                                        ? 'Install DTC'
                                        : 'Download DTC'}
                              </span>
                            </button>
                          )}

                          {plan.is_jf17_airspace_compatible && (
                            <button
                              type="button"
                              disabled={dtcState === 'loading'}
                              onClick={() => void handleInstallJf17Airspace(plan)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                dtcState === 'done'
                                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                                  : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-300'
                              }`}
                              title={
                                isTauriRuntime()
                                  ? 'Install JF-17 Custom Airspace'
                                  : 'Download JF-17 Custom Airspace'
                              }
                            >
                              <DownloadSimple className="w-3.5 h-3.5" />
                              <span>
                                {dtcState === 'done'
                                  ? isTauriRuntime()
                                    ? 'Airspace Installed ✓'
                                    : 'Airspace Downloaded ✓'
                                  : isTauriRuntime()
                                    ? 'JF-17 Airspace'
                                    : 'Download Airspace'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
