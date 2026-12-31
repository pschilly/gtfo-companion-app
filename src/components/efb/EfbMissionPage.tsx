import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneLanding,
  AirplaneTakeoff,
  AirplaneTilt,
  CalendarBlank,
  Check,
  CheckCircle,
  Circle,
  Clock,
  CloudSun,
  Copy,
  Crosshair,
  Flag,
  GlobeHemisphereWest,
  Images,
  MapPin,
  Note,
  Radio,
  ShieldChevron,
  Target,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import {
  CalendarEventItem,
  CampaignItem,
  CampaignMissionAor,
  CampaignMissionItem,
  CampaignMissionSortieBrief,
  FlightPlanDetail,
  FlightPlanDivert,
  TrainingMapItem,
} from '../../types';
import { KneeboardDataPayload } from '../../types/kneeboard';
import { formatLoadoutSummary } from '../../utils/formatters';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';

export interface EfbMissionPageProps {
  plan: FlightPlanDetail;
  kneeboardData: KneeboardDataPayload | null;
  campaign: CampaignItem | null;
  trainingMap: TrainingMapItem | null;
  mission: CampaignMissionItem | null;
  sortie: CampaignMissionSortieBrief | null;
  calendarEvent: CalendarEventItem | null;
}

const SMEAC_SECTIONS: Array<{
  key: keyof NonNullable<CampaignMissionItem['smeac']>;
  label: string;
}> = [
  { key: 'situation', label: '1. Situation' },
  { key: 'mission', label: '2. Mission' },
  { key: 'execution', label: '3. Execution' },
  { key: 'admin_logistics', label: '4. Admin & Logistics' },
  { key: 'command_signals', label: '5. Command & Signals' },
];

const EFB_PROSE_CLASSES =
  'max-w-none text-sm text-stone-200 leading-relaxed [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-stone-100 [&_h1]:mt-4 [&_h1]:mb-2 [&_h1:first-child]:mt-0 [&_h1]:pb-1 [&_h1]:border-b [&_h1]:border-stone-800 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-amber-300 [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2:first-child]:mt-0 [&_h3]:font-display [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-stone-100 [&_h3]:mt-3 [&_h3]:mb-1 [&_h3:first-child]:mt-0 [&_h4]:font-display [&_h4]:text-xs [&_h4]:font-bold [&_h4]:uppercase [&_h4]:tracking-wider [&_h4]:text-stone-300 [&_h4]:mt-2.5 [&_h4]:mb-1 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:list-outside [&_ul]:pl-5 [&_ul]:my-2 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:list-outside [&_ol]:pl-5 [&_ol]:my-2 [&_ol]:space-y-1 [&_strong]:text-amber-200 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-500/50 [&_blockquote]:pl-3 [&_blockquote]:py-0.5 [&_blockquote]:my-2 [&_blockquote]:text-stone-300 [&_blockquote]:italic [&_hr]:my-3 [&_hr]:border-stone-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-stone-950 [&_code]:border [&_code]:border-stone-800 [&_code]:font-mono [&_code]:text-xs [&_code]:text-amber-300';

function renderInlineMarkdownInHtml(html: string): string {
  return html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith('<')) return part;
      return part
        .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
        .replace(/__([^_\n]+?)__/g, '<u>$1</u>')
        .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>')
        .replace(/(^|[^\w*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>')
        .replace(/`([^`\n]+?)`/g, '<code>$1</code>');
    })
    .join('');
}

function normalizeBriefingHtml(html?: string | null): string {
  if (!html) return '';
  let out = /<(p|div|h[1-6]|ul|ol|li|blockquote|pre|table)\b/i.test(html)
    ? html
    : html
        .split(/\r?\n\s*\r?\n/)
        .map((block) => `<p>${block.trim().replace(/\r?\n/g, '<br />')}</p>`)
        .join('');

  out = out.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, (full, inner: string) => {
    if (!/<br\s*\/?>/i.test(inner)) return full;
    const lines = inner.split(/<br\s*\/?>/i);
    const hasBlockMarkdown = lines.some((l) => {
      const t = l.replace(/<\/?(?:strong|b|em|i)>/gi, '').trim();
      return /^(#{1,4}\s+|[-*•]\s+|\d+\.\s+|&gt;\s+|---+$|\*\*\*+$|___+$)/.test(t);
    });
    if (!hasBlockMarkdown) return full;
    return lines
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `<p>${l}</p>`)
      .join('');
  });

  out = out.replace(
    /<p[^>]*>\s*(?:<(?:strong|b)[^>]*>)?\s*(#{1,4})\s+([\s\S]*?)\s*(?:<\/(?:strong|b)>)?\s*<\/p>/gi,
    (_m, hashes: string, inner: string) => {
      const level = Math.min(4, Math.max(1, hashes.length));
      return `<h${level}>${inner.trim()}</h${level}>`;
    }
  );
  out = out.replace(/<p[^>]*>\s*(?:---+|\*\*\*+|___+)\s*<\/p>/gi, '<hr />');
  out = out.replace(/<p[^>]*>\s*&gt;\s+([\s\S]*?)<\/p>/gi, '<blockquote><p>$1</p></blockquote>');
  out = out.replace(/(?:<p[^>]*>\s*[-*•]\s+[\s\S]*?<\/p>\s*)+/gi, (block) => {
    const items = block.replace(/<p[^>]*>\s*[-*•]\s+([\s\S]*?)<\/p>/gi, '<li>$1</li>');
    return `<ul>${items}</ul>`;
  });
  out = out.replace(/(?:<p[^>]*>\s*\d+\.\s+[\s\S]*?<\/p>\s*)+/gi, (block) => {
    const items = block.replace(/<p[^>]*>\s*\d+\.\s+([\s\S]*?)<\/p>/gi, '<li>$1</li>');
    return `<ol>${items}</ol>`;
  });

  return sanitizeRichHtml(renderInlineMarkdownInHtml(out));
}

function formatDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    });
  } catch {
    return iso;
  }
}

function formatAorSummary(aor?: CampaignMissionAor | null): string | null {
  if (!aor || !aor.type) return null;
  const type = aor.type.toLowerCase();
  const labelPrefix = aor.label ? `${aor.label}: ` : '';
  if (type === 'circle') {
    return `${labelPrefix}Radial (${aor.radius_nm ?? 10} NM)`;
  }
  if (type === 'box') {
    return `${labelPrefix}Bounding Box`;
  }
  return `${labelPrefix}Polygon`;
}

function formatDivertsList(diverts?: Array<FlightPlanDivert | string>): string {
  if (!diverts || diverts.length === 0) return 'None assigned';
  return diverts
    .map((d) => (typeof d === 'string' ? d : d.icao ? `${d.name} (${d.icao})` : d.name))
    .join(', ');
}

function getStatusPillClass(status?: string | null): string {
  const s = (status || '').toLowerCase();
  if (s === 'active' || s === 'open') {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  }
  if (s === 'completed') {
    return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  }
  if (s === 'cancelled' || s === 'failed') {
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
  return 'bg-stone-800 text-stone-300 border-stone-700';
}

function getPriorityBadge(priority?: string): { label: string; classes: string } {
  switch ((priority || 'low').toLowerCase()) {
    case 'high':
      return {
        label: 'HIGH',
        classes: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      };
    case 'medium':
      return {
        label: 'MED',
        classes: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      };
    default:
      return {
        label: 'STD',
        classes: 'bg-stone-800 text-stone-300 border-stone-700',
      };
  }
}

export const EfbMissionPage: React.FC<EfbMissionPageProps> = ({
  plan,
  kneeboardData,
  campaign,
  trainingMap,
  mission,
  sortie,
  calendarEvent,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        window.setTimeout(() => {
          setCopiedKey((prev) => (prev === key ? null : prev));
        }, 1600);
      })
      .catch(() => {});
  };

  const theatreName =
    campaign?.theatre ||
    trainingMap?.theatre ||
    kneeboardData?.theatre_name ||
    plan.campaign?.theatre ||
    'Unknown Theatre';

  const operationName =
    campaign?.name ||
    trainingMap?.name ||
    plan.campaign?.name ||
    kneeboardData?.campaign_name ||
    'Standalone Operation';

  const dcsServerName =
    campaign?.dcsServer || trainingMap?.dcsServer || kneeboardData?.server_name || null;

  const taskingLabel =
    mission?.taskingName ||
    (plan.tasking as { label?: string; name?: string } | null)?.label ||
    (plan.tasking as { label?: string; name?: string } | null)?.name ||
    null;

  const isLinkedToMission = Boolean(mission || sortie || calendarEvent);

  const descriptionHtml = useMemo(
    () => normalizeBriefingHtml(mission?.descriptionHtml),
    [mission?.descriptionHtml]
  );

  const smeacEntries = useMemo(() => {
    if (!mission?.smeac) return [];
    return SMEAC_SECTIONS.map((sec) => ({
      ...sec,
      html: normalizeBriefingHtml(mission.smeac?.[sec.key]),
    })).filter((s) => Boolean(s.html));
  }, [mission?.smeac]);

  const sortieNotesHtml = useMemo(() => {
    const raw =
      sortie?.notesHtml ||
      sortie?.notes ||
      calendarEvent?.notes_html ||
      calendarEvent?.notes ||
      null;
    return normalizeBriefingHtml(raw);
  }, [calendarEvent?.notes, calendarEvent?.notes_html, sortie?.notes, sortie?.notesHtml]);

  const planDescriptionHtml = useMemo(
    () => normalizeBriefingHtml(kneeboardData?.description_html || plan.description),
    [kneeboardData?.description_html, plan.description]
  );

  const planRemarksHtml = useMemo(
    () => normalizeBriefingHtml(kneeboardData?.remarks_html || plan.remarks),
    [kneeboardData?.remarks_html, plan.remarks]
  );

  const loadoutSummary = useMemo(() => {
    if (plan.formatted_loadout) return formatLoadoutSummary(plan.formatted_loadout);
    if (kneeboardData?.loadout) return formatLoadoutSummary(kneeboardData.loadout);
    return null;
  }, [kneeboardData?.loadout, plan.formatted_loadout]);

  const matchingFlightId = plan.flight_id ?? plan.flight?.id ?? null;
  const planCallsignNorm = (plan.callsign || '').trim().toLowerCase();

  const sortieAttendees = sortie?.attendees || [];
  const supportAttendees = useMemo(
    () => sortieAttendees.filter((a) => a.isSupport),
    [sortieAttendees]
  );
  const pilotAttendees = useMemo(
    () => sortieAttendees.filter((a) => !a.isSupport && !a.isOpfor),
    [sortieAttendees]
  );
  const opforAttendees = useMemo(
    () => sortieAttendees.filter((a) => a.isOpfor),
    [sortieAttendees]
  );

  const totalObjectives = mission?.objectives?.length || 0;
  const completedObjectives =
    mission?.objectives?.filter((o) => o.isCompleted || o.status === 'completed').length || 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
      {/* 1. OPERATION & SORTIE HEADER BANNER */}
      <div className="rounded-2xl border border-stone-800 bg-gradient-to-br from-stone-900 via-stone-900/95 to-stone-950 p-5 sm:p-6 shadow-xl space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-mono font-bold uppercase tracking-wider">
                <Flag className="w-3.5 h-3.5" weight="duotone" />
                <span>{isLinkedToMission ? 'Mission Briefing' : 'Standalone ATC-Filed Plan'}</span>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 text-stone-200 text-xs font-semibold">
                {operationName}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 text-stone-300 text-xs font-mono">
                <GlobeHemisphereWest className="w-3.5 h-3.5 text-sky-400" weight="duotone" />
                <span>{theatreName}</span>
              </span>
              {dcsServerName && (
                <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-300 text-xs font-semibold">
                  {dcsServerName}
                </span>
              )}
              {mission?.status && (
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold uppercase ${getStatusPillClass(
                    mission.status
                  )}`}
                >
                  {mission.statusLabel || mission.status}
                </span>
              )}
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-100 tracking-tight leading-tight">
              {mission?.name || plan.mission?.name || plan.callsign || plan.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-stone-300">
              {taskingLabel && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                  <Crosshair className="w-4 h-4" weight="duotone" />
                  <span>{taskingLabel}</span>
                </span>
              )}
              {(mission?.squadronName || plan.squadron?.name) && (
                <span className="text-stone-300">
                  Unit: <strong className="text-stone-100">{mission?.squadronName || plan.squadron?.name}</strong>
                </span>
              )}
              {(mission?.missionTime || plan.mission?.mission_time || kneeboardData?.mission_time) && (
                <span className="inline-flex items-center gap-1.5 font-mono text-stone-300">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span>
                    Sim Time: {mission?.missionTime || plan.mission?.mission_time || kneeboardData?.mission_time}
                  </span>
                </span>
              )}
              {(mission?.weather || kneeboardData?.weather) && (
                <span className="inline-flex items-center gap-1.5 text-stone-300">
                  <CloudSun className="w-4 h-4 text-sky-400" weight="duotone" />
                  <span>{mission?.weather || kneeboardData?.weather}</span>
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-start lg:items-end gap-1.5 bg-stone-950/90 border border-stone-800 rounded-xl px-4 py-3 min-w-[230px]">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Assigned Sortie
            </div>
            <div className="font-display font-bold text-base text-amber-300">
              {sortie?.name || plan.sortie?.name || (calendarEvent ? calendarEvent.name : 'General Sortie')}
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-mono text-stone-300">
              <CalendarBlank className="w-3.5 h-3.5 text-emerald-400" />
              <span>
                {formatDateTime(
                  sortie?.scheduledAt ||
                    plan.sortie?.scheduled_at ||
                    calendarEvent?.scheduled_at ||
                    mission?.startTime ||
                    plan.mission?.start_time
                )}
              </span>
            </div>
            {plan.filed_at && (
              <div className="text-[11px] font-mono text-emerald-400">
                ATC Filed: {formatDateTime(plan.filed_at)}
              </div>
            )}
          </div>
        </div>

        {/* At-a-glance Flight Assignment Strip */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-2 border-t border-stone-800/80">
          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Callsign / ID
            </div>
            <div className="font-display font-bold text-base text-stone-100 mt-0.5 truncate">
              {plan.callsign || plan.name}
            </div>
            <div className="text-xs font-mono text-amber-400">#{plan.identifier}</div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Airframe
            </div>
            <div className="font-display font-bold text-base text-stone-100 mt-0.5 truncate flex items-center gap-1.5">
              <AirplaneTilt className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
              <span className="truncate">{plan.airframe?.name || 'Aircraft'}</span>
            </div>
            <div className="text-xs font-mono text-stone-400 truncate">
              {plan.squadron?.abbreviation || plan.squadron?.name || 'Flight'}
            </div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Departure
            </div>
            <div className="font-mono font-bold text-sm text-sky-300 mt-1 flex items-center gap-1.5 truncate">
              <AirplaneTakeoff className="w-4 h-4 shrink-0" />
              <span className="truncate">{plan.departure_airfield || '—'}</span>
            </div>
            <div className="text-xs font-mono text-stone-400 mt-0.5">
              Launch: {plan.launch_time || kneeboardData?.launch_time || '—'}
            </div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Destination
            </div>
            <div className="font-mono font-bold text-sm text-indigo-300 mt-1 flex items-center gap-1.5 truncate">
              <AirplaneLanding className="w-4 h-4 shrink-0" />
              <span className="truncate">{plan.destination_airfield || '—'}</span>
            </div>
            <div className="text-xs font-mono text-amber-300/90 truncate mt-0.5" title={formatDivertsList(plan.diverts)}>
              ALT: {formatDivertsList(plan.diverts)}
            </div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Rules / Fuel
            </div>
            <div className="font-mono font-bold text-base text-stone-100 mt-0.5">
              {plan.flight_rules || 'VFR'}
            </div>
            <div className="text-xs font-mono text-amber-400">
              {kneeboardData?.formatted_fuel || (plan.fuel_amount ? `${plan.fuel_amount} lbs` : 'Standard')}
            </div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-stone-400">
              Route Profile
            </div>
            <div className="font-mono font-bold text-base text-emerald-300 mt-0.5">
              {kneeboardData?.route_metrics?.total_distance_nm
                ? `${kneeboardData.route_metrics.total_distance_nm} NM`
                : `${plan.route_summary?.waypoint_count || plan.route_points?.length || 0} WPTs`}
            </div>
            <div className="text-xs font-mono text-stone-400">
              {kneeboardData?.route_metrics?.ete_formatted
                ? `ETE ${kneeboardData.route_metrics.ete_formatted}`
                : `${plan.route_points?.length || 0} pts plotted`}
            </div>
          </div>
        </div>

        {loadoutSummary && (
          <div className="px-4 py-2.5 rounded-xl bg-stone-950/80 border border-stone-800 flex items-center gap-2.5 text-sm">
            <span className="font-mono font-bold uppercase text-xs text-amber-400 shrink-0">
              Loadout
            </span>
            <span className="text-stone-200 truncate" title={loadoutSummary}>
              {loadoutSummary}
            </span>
          </div>
        )}
      </div>

      {/* 2. MISSION OBJECTIVES */}
      {mission && mission.objectives && mission.objectives.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-5 h-5 text-amber-400" weight="duotone" />
              <h2 className="font-display text-lg font-bold text-stone-100">
                Mission Objectives
              </h2>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 font-mono text-xs font-bold text-stone-200">
              {completedObjectives} / {totalObjectives} Complete
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {mission.objectives.map((obj, idx) => {
              const pri = getPriorityBadge(obj.priority);
              const isDone = obj.isCompleted || obj.status === 'completed';
              const aorSummary = formatAorSummary(obj.aor);
              const copyId = `obj-mgrs-${idx}`;

              return (
                <div
                  key={`${obj.index ?? idx}-${obj.name}`}
                  className={`rounded-xl border p-4 space-y-2.5 ${
                    isDone
                      ? 'bg-emerald-950/20 border-emerald-500/35'
                      : 'bg-stone-950/80 border-stone-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {isDone ? (
                        <CheckCircle
                          className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5"
                          weight="fill"
                        />
                      ) : (
                        <Circle className="w-5 h-5 text-stone-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1">
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold ${pri.classes}`}
                          >
                            {pri.label}
                          </span>
                          <span className="text-[11px] font-mono text-stone-500">
                            OBJ #{idx + 1}
                          </span>
                          {isDone && (
                            <span className="text-[10px] font-mono font-bold uppercase text-emerald-400">
                              Completed
                            </span>
                          )}
                        </div>
                        <div className="font-semibold text-sm text-stone-100 leading-snug">
                          {obj.name || obj.objective}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {obj.mgrs && (
                      <button
                        type="button"
                        onClick={() => handleCopy(copyId, obj.mgrs!)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 font-mono font-semibold text-amber-300 cursor-pointer"
                        title="Copy MGRS grid"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>{obj.mgrs}</span>
                        {copiedKey === copyId ? (
                          <Check className="w-3 h-3 text-emerald-400" weight="bold" />
                        ) : (
                          <Copy className="w-3 h-3 text-stone-400" />
                        )}
                      </button>
                    )}
                    {aorSummary && (
                      <span className="px-2 py-1 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 font-mono">
                        {aorSummary}
                      </span>
                    )}
                    {(obj.squadrons || []).map((sq) => (
                      <span
                        key={sq.id}
                        className="px-2 py-1 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 font-medium"
                      >
                        {sq.abbreviation || sq.name}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. MISSION FREQUENCIES STRIP */}
      {mission && mission.frequencies && mission.frequencies.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
          <div className="flex items-center gap-2">
            <Radio className="w-5 h-5 text-sky-400" weight="duotone" />
            <h2 className="font-display text-lg font-bold text-stone-100">
              Mission Frequencies
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {mission.frequencies.map((freq, idx) => {
              const key = `m-freq-${idx}`;
              return (
                <button
                  key={`${freq.name}-${freq.frequency}-${idx}`}
                  type="button"
                  onClick={() => handleCopy(key, freq.frequency)}
                  className="text-left rounded-xl bg-stone-950/85 hover:bg-stone-950 border border-stone-800 hover:border-sky-500/50 p-3.5 flex items-start justify-between gap-2 transition cursor-pointer"
                  title="Click to copy frequency"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-stone-100 truncate">
                      {freq.name}
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="font-mono font-bold text-lg text-amber-300">
                        {freq.frequency}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 font-mono text-[10px] font-bold text-sky-300 uppercase">
                        {freq.band} {freq.modulation}
                      </span>
                    </div>
                    {freq.notes && (
                      <div className="text-xs text-stone-400 mt-1 leading-snug">{freq.notes}</div>
                    )}
                  </div>
                  <span className="p-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-400 shrink-0">
                    {copiedKey === key ? (
                      <Check className="w-4 h-4 text-emerald-400" weight="bold" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. ASSIGNED PACKAGE & SORTIE ROSTER */}
      {((mission?.flights?.length || 0) > 0 || sortieAttendees.length > 0) && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UsersThree className="w-5 h-5 text-emerald-400" weight="duotone" />
              <h2 className="font-display text-lg font-bold text-stone-100">
                Package &amp; Sortie Roster
              </h2>
            </div>
            {sortieAttendees.length > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 font-mono text-xs text-stone-300">
                {sortieAttendees.length} Assigned
              </span>
            )}
          </div>

          {mission && mission.flights && mission.flights.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {mission.flights.map((fl) => {
                const isMyFlight =
                  (matchingFlightId !== null && Number(fl.id) === Number(matchingFlightId)) ||
                  (planCallsignNorm !== '' &&
                    fl.callsign.trim().toLowerCase() === planCallsignNorm);
                return (
                  <div
                    key={fl.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${
                      isMyFlight
                        ? 'bg-amber-500/10 border-amber-500/60 ring-1 ring-amber-500/25'
                        : 'bg-stone-950/80 border-stone-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-base text-stone-100">
                        {fl.callsign}
                      </span>
                      {isMyFlight && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500 text-stone-950 font-mono text-[10px] font-bold uppercase">
                          Your Flight
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-stone-400 flex flex-wrap gap-x-2 gap-y-0.5">
                      {fl.airframeName && <span className="text-stone-200">{fl.airframeName}</span>}
                      {fl.task && <span>• {fl.task}</span>}
                      {fl.frequency && (
                        <span className="font-mono text-sky-300">• {fl.frequency}</span>
                      )}
                    </div>
                    {fl.slots.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-stone-800/80">
                        {fl.slots.map((slot) => (
                          <div
                            key={slot.position}
                            className="flex items-center justify-between text-xs font-mono"
                          >
                            <span className="text-stone-500">-{slot.position}</span>
                            <span className="text-stone-200 truncate max-w-[180px]">
                              {slot.pilotName || 'Open'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {sortieAttendees.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-stone-800/80">
              {supportAttendees.length > 0 && (
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 mb-2">
                    Command &amp; Support Staff ({supportAttendees.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {supportAttendees.map((att) => (
                      <div
                        key={att.id}
                        className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 flex items-center gap-2 text-xs"
                      >
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[10px] font-bold uppercase">
                          {att.roleLabel || att.role}
                        </span>
                        <span className="font-semibold text-stone-100">{att.callsign}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {pilotAttendees.length > 0 && (
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-400 mb-2">
                    BLUFOR Flight Lineup ({pilotAttendees.length})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {pilotAttendees.map((att) => (
                      <div
                        key={att.id}
                        className="px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-100 truncate">
                            {att.callsign}
                          </div>
                          <div className="text-stone-400 truncate">
                            {att.squadronAbbreviation || att.squadronName || 'Unassigned'}
                            {att.airframeAbbreviation || att.airframeName
                              ? ` • ${att.airframeAbbreviation || att.airframeName}`
                              : ''}
                          </div>
                        </div>
                        {att.flightCallsign && (
                          <span className="font-mono font-bold text-amber-300 shrink-0">
                            {att.flightCallsign}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {opforAttendees.length > 0 && (
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-rose-400 mb-2">
                    OPFOR Lineup ({opforAttendees.length})
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {opforAttendees.map((att) => (
                      <div
                        key={att.id}
                        className="px-3 py-1.5 rounded-lg bg-rose-950/25 border border-rose-500/30 text-xs flex items-center gap-2"
                      >
                        <span className="font-semibold text-rose-200">{att.callsign}</span>
                        {att.flightCallsign && (
                          <span className="font-mono text-rose-300">{att.flightCallsign}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 5. SMEAC & TACTICAL BRIEFING */}
      {(descriptionHtml || smeacEntries.length > 0 || sortieNotesHtml || planDescriptionHtml || planRemarksHtml) && (
        <section className="space-y-4">
          {descriptionHtml && (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 sm:p-6 shadow-lg space-y-2.5">
              <div className="flex items-center gap-2">
                <ShieldChevron className="w-5 h-5 text-amber-400" weight="duotone" />
                <h2 className="font-display text-lg font-bold text-stone-100">
                  Mission Overview
                </h2>
              </div>
              <div
                className={EFB_PROSE_CLASSES}
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
            </div>
          )}

          {smeacEntries.map((sec) => (
            <div
              key={sec.key}
              className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 sm:p-6 shadow-lg space-y-2.5"
            >
              <h3 className="font-display text-base font-bold uppercase tracking-wide text-amber-300 border-b border-stone-800 pb-2">
                {sec.label}
              </h3>
              <div
                className={EFB_PROSE_CLASSES}
                dangerouslySetInnerHTML={{ __html: sec.html }}
              />
            </div>
          ))}

          {sortieNotesHtml && (
            <div className="rounded-2xl border border-sky-500/35 bg-sky-950/15 p-5 sm:p-6 shadow-lg space-y-2.5">
              <div className="flex items-center gap-2">
                <Note className="w-5 h-5 text-sky-400" weight="duotone" />
                <h2 className="font-display text-lg font-bold text-sky-200">
                  Sortie Briefing Notes
                </h2>
              </div>
              <div
                className={EFB_PROSE_CLASSES}
                dangerouslySetInnerHTML={{ __html: sortieNotesHtml }}
              />
            </div>
          )}

          {(planDescriptionHtml || planRemarksHtml) && (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-950/10 p-5 sm:p-6 shadow-lg space-y-3">
              <div className="flex items-center gap-2">
                <Note className="w-5 h-5 text-amber-400" weight="duotone" />
                <h2 className="font-display text-lg font-bold text-amber-200">
                  Flight Plan Notes &amp; Dispatch Remarks
                </h2>
              </div>
              {planDescriptionHtml && (
                <div
                  className={EFB_PROSE_CLASSES}
                  dangerouslySetInnerHTML={{ __html: planDescriptionHtml }}
                />
              )}
              {planRemarksHtml && (
                <div className="rounded-xl bg-stone-950/80 border-l-4 border-amber-500 p-4">
                  <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 mb-1">
                    Dispatch Remarks
                  </div>
                  <div
                    className={EFB_PROSE_CLASSES}
                    dangerouslySetInnerHTML={{ __html: planRemarksHtml }}
                  />
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 6. MISSION BRIEFING IMAGERY */}
      {mission && mission.images && mission.images.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
          <div className="flex items-center gap-2">
            <Images className="w-5 h-5 text-emerald-400" weight="duotone" />
            <h2 className="font-display text-lg font-bold text-stone-100">
              Briefing Imagery ({mission.images.length})
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {mission.images.map((url, idx) => (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={() =>
                  setLightboxImage({
                    url,
                    title: `${mission.name} — Briefing Image ${idx + 1}`,
                  })
                }
                className="group relative rounded-xl overflow-hidden border border-stone-800 hover:border-amber-500/60 bg-stone-950 aspect-video cursor-pointer"
              >
                <img
                  src={url}
                  alt={`Briefing Image ${idx + 1}`}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Lightbox Modal */}
      {lightboxImage &&
        createPortal(
          <div
            className="fixed inset-0 z-[200] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setLightboxImage(null)}
          >
            <div
              className="relative max-w-6xl w-full max-h-[92vh] flex flex-col gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between text-stone-200">
                <span className="font-display font-bold text-sm truncate">
                  {lightboxImage.title}
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxImage(null)}
                  className="p-2 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="w-full max-h-[84vh] object-contain rounded-xl border border-stone-800 bg-stone-950"
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
