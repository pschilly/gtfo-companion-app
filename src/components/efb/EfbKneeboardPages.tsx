import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LooseOutputData } from '@bloklabs/core';
import { BlokView } from '@bloklabs/react';
import {
  AirplaneLanding,
  AirplaneTakeoff,
  ArrowsInSimple,
  ArrowsOutSimple,
  BookOpen,
  Broadcast,
  Check,
  CloudSun,
  Compass,
  Copy,
  Crosshair,
  Images,
  Info,
  ListBullets,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  Path,
  Radio,
  ShieldCheck,
  ShieldWarning,
  Target,
  Warning,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { FlightPlanDetail } from '../../types';
import {
  KneeboardAirfieldChart,
  KneeboardAtisRow,
  KneeboardCommRadio,
  KneeboardDataPayload,
  KneeboardStandardPage,
} from '../../types/kneeboard';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';
import {
  normalizeSearchableTableData,
  SEARCHABLE_TABLE_BLOCK_TYPE,
  SearchableTableView,
} from '../blok/SearchableTableBlock';
import { MarkdownViewer } from '../MarkdownViewer';
import { RIBBON_RACK_FELT_STYLE } from '../RibbonRack';
import {
  getAirframeKey,
  getAirframeLoadoutImageUrl,
  getPylonSvgPaths,
} from '../../views/campaigns/map/flightPlanner/helpers';

export interface EfbTocEntry {
  id: string;
  pageNumber: number;
  title: string;
  scope: string;
  accentClass?: string;
}

const EFB_PROSE_CLASSES =
  'max-w-none text-sm text-stone-200 leading-relaxed [&_h1]:font-display [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-stone-100 [&_h1]:mt-4 [&_h1]:mb-2 [&_h1:first-child]:mt-0 [&_h1]:pb-1 [&_h1]:border-b [&_h1]:border-stone-800 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-bold [&_h2]:text-amber-300 [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2:first-child]:mt-0 [&_h3]:font-display [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-stone-100 [&_h3]:mt-3 [&_h3]:mb-1 [&_h3:first-child]:mt-0 [&_p]:mb-2 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:list-outside [&_ul]:pl-5 [&_ul]:my-2 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:list-outside [&_ol]:pl-5 [&_ol]:my-2 [&_ol]:space-y-1 [&_strong]:text-amber-200 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-500/50 [&_blockquote]:pl-3 [&_blockquote]:py-0.5 [&_blockquote]:my-2 [&_blockquote]:text-stone-300 [&_blockquote]:italic [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-stone-950 [&_code]:border [&_code]:border-stone-800 [&_code]:font-mono [&_code]:text-xs [&_code]:text-amber-300';

const EFB_BLOK_VIEW_CLASSES =
  `${EFB_PROSE_CLASSES} space-y-2 [&_h4]:font-display [&_h4]:text-sm [&_h4]:font-bold [&_h4]:uppercase [&_h4]:tracking-wider [&_h4]:text-stone-200 [&_h4]:mt-3 [&_h4]:mb-1 [&_a]:text-amber-400 [&_a]:underline [&_a]:hover:text-amber-300 [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-stone-800 [&_pre]:bg-stone-950 [&_pre]:p-3 [&_pre]:overflow-x-auto [&_pre]:my-3 [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-stone-200 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_table]:text-xs [&_th]:bg-stone-950 [&_th]:text-amber-300 [&_th]:font-mono [&_th]:font-bold [&_th]:uppercase [&_th]:tracking-wider [&_th]:text-left [&_th]:border [&_th]:border-stone-800 [&_th]:px-3 [&_th]:py-2 [&_td]:border [&_td]:border-stone-800 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_tr:nth-child(even)_td]:bg-stone-950/40 [&_hr]:border-0 [&_hr]:border-t [&_hr]:border-stone-800 [&_hr]:my-4 [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-xl [&_img]:my-3 [&_figure]:my-3 [&_figcaption]:text-xs [&_figcaption]:text-stone-400 [&_figcaption]:mt-1.5 [&_mark]:bg-amber-500/25 [&_mark]:text-amber-200 [&_mark]:px-1 [&_mark]:rounded [&_details]:rounded-xl [&_details]:border [&_details]:border-stone-800 [&_details]:bg-stone-950/60 [&_details]:px-3.5 [&_details]:py-2.5 [&_details]:my-2 [&_summary]:cursor-pointer [&_summary]:font-semibold [&_summary]:text-stone-100 [&_[data-blok-tool=callout]]:rounded-xl [&_[data-blok-tool=callout]]:border [&_[data-blok-tool=callout]]:border-amber-500/30 [&_[data-blok-tool=callout]]:bg-amber-950/20 [&_[data-blok-tool=callout]]:p-3.5 [&_[data-blok-tool=callout]]:my-2 [&_[data-blok-tool=columnList]]:grid [&_[data-blok-tool=columnList]]:grid-cols-1 [&_[data-blok-tool=columnList]]:md:grid-cols-2 [&_[data-blok-tool=columnList]]:gap-4`;

function fmtNum(val: number | string | null | undefined): string {
  if (val === null || val === undefined || val === '') return '';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

function fmtHeading3(deg: number | null | undefined): string {
  const num = Number(deg ?? 0);
  const norm = ((Math.round(num) % 360) + 360) % 360;
  return `${String(norm).padStart(3, '0')}° MAG`;
}

function rulesBadgeClass(rules?: string | null): string {
  const upper = (rules || 'VFR').toUpperCase();
  if (upper === 'IFR' || upper === 'LIFR') {
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
  return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
}

function wxCatBadgeClass(cat?: string | null): string {
  const upper = (cat || 'VFR').toUpperCase();
  if (upper === 'LIFR') return 'bg-purple-500/20 text-purple-300 border-purple-500/40';
  if (upper === 'IFR') return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (upper === 'MVFR') return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
}

function seqBadgeClass(seq: number): string {
  if (seq === 2) return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40';
  if (seq === 3) return 'bg-teal-500/20 text-teal-300 border-teal-500/40';
  return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
}

function useCopyState() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copy = (key: string, text: string) => {
    if (!text) return;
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
  return { copiedKey, copy };
}

const EfbPageHeaderCard: React.FC<{
  badge: string;
  badgeClass: string;
  title: string;
  subtitle: React.ReactNode;
  icon: React.ReactNode;
  data: KneeboardDataPayload;
  rightMetaLabel?: string;
  rightMetaValue?: string;
}> = ({
  badge,
  badgeClass,
  title,
  subtitle,
  icon,
  data,
  rightMetaLabel = 'Plan ID',
  rightMetaValue,
}) => (
  <div className="rounded-2xl border border-stone-800 bg-gradient-to-br from-stone-900 via-stone-900/95 to-stone-950 p-5 sm:p-6 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
    <div className="flex items-start gap-3.5 min-w-0">
      <div className="w-11 h-11 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0 mt-0.5">
        {icon}
      </div>
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-0.5 rounded-lg border font-mono text-xs font-bold uppercase tracking-wider ${badgeClass}`}
          >
            {badge}
          </span>
          <span className="px-2 py-0.5 rounded-lg bg-stone-950 border border-stone-800 font-mono text-xs font-bold text-amber-300">
            {data.callsign}
          </span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-100 tracking-tight leading-tight">
          {title}
        </h1>
        <div className="text-sm text-stone-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          {subtitle}
        </div>
      </div>
    </div>

    <div className="flex items-center gap-3 shrink-0 self-start lg:self-center">
      {data.squadron_logo_base64 ? (
        <img
          src={data.squadron_logo_base64}
          alt={data.squadron_name || 'Squadron Patch'}
          className="h-12 w-auto max-w-[60px] rounded-lg object-contain bg-stone-950/60 p-1 border border-stone-800"
        />
      ) : null}
      <div className="rounded-xl bg-stone-950/90 border border-stone-800 px-3.5 py-2 text-left lg:text-right">
        <div className="text-[10px] font-mono uppercase tracking-wider text-stone-500">
          {rightMetaLabel}
        </div>
        <div className="font-mono font-bold text-sm text-stone-100">
          {rightMetaValue ?? data.identifier}
        </div>
      </div>
    </div>
  </div>
);

const EfbCopyChip: React.FC<{
  value: string;
  label?: string;
  isCopied: boolean;
  onCopy: () => void;
  className?: string;
}> = ({ value, label, isCopied, onCopy, className = '' }) => (
  <button
    type="button"
    onClick={onCopy}
    title={`Click to copy ${label || value}`}
    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 font-mono text-xs sm:text-sm transition cursor-pointer ${className}`}
  >
    <span>{value}</span>
    {isCopied ? (
      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" weight="bold" />
    ) : (
      <Copy className="w-3.5 h-3.5 text-stone-500 shrink-0" />
    )}
  </button>
);

const EfbCalloutCard: React.FC<{
  title: string;
  accentClass?: string;
  borderClass?: string;
  children: React.ReactNode;
}> = ({
  title,
  accentClass = 'text-amber-300',
  borderClass = 'border-l-amber-500',
  children,
}) => (
  <div
    className={`rounded-2xl border border-stone-800 border-l-4 ${borderClass} bg-stone-900/90 p-5 shadow-lg space-y-2`}
  >
    <div className={`font-mono text-xs font-bold uppercase tracking-wider ${accentClass}`}>
      {title}
    </div>
    <div className="text-sm text-stone-300 leading-relaxed space-y-1.5">{children}</div>
  </div>
);

const EfbInfoTile: React.FC<{
  label: string;
  value: React.ReactNode;
  valueClass?: string;
  mono?: boolean;
  sub?: React.ReactNode;
}> = ({ label, value, valueClass = 'text-stone-100', mono = false, sub }) => (
  <div className="rounded-xl bg-stone-950/85 border border-stone-800/90 p-3.5 space-y-1 min-w-0">
    <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-stone-400">
      {label}
    </div>
    <div
      className={`text-base font-bold leading-snug break-words ${mono ? 'font-mono' : 'font-display'} ${valueClass}`}
    >
      {value}
    </div>
    {sub ? <div className="text-xs text-stone-400 font-mono">{sub}</div> : null}
  </div>
);

const formatDivertFreqs = (
  freqs?: Array<string | { freq?: string; frequency?: string }>
): string => {
  if (!Array.isArray(freqs) || freqs.length === 0) return '—';
  const joined = freqs
    .map((f) => (typeof f === 'string' ? f : f?.freq || f?.frequency || ''))
    .filter(Boolean)
    .join(', ');
  return joined || '—';
};

const formatDivertRunways = (
  rwys?: Array<string | { name?: string; heading?: string }>
): string => {
  if (!Array.isArray(rwys) || rwys.length === 0) return '';
  const names = rwys
    .map((r) => (typeof r === 'string' ? r : r?.name || r?.heading || ''))
    .filter(Boolean);
  return names.length > 0 ? `RWY: ${names.join('/')}` : '';
};

const EfbPageShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">{children}</div>
);

const EfbImageLightbox: React.FC<{
  src: string;
  title: string;
  onClose: () => void;
}> = ({ src, title, onClose }) =>
  createPortal(
    <div
      className="fixed inset-0 z-[200] bg-black/92 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative max-w-[95vw] max-h-[95vh] flex flex-col gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 text-stone-200">
          <span className="font-display font-bold text-sm truncate">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <img
          src={src}
          alt={title}
          className="max-w-full max-h-[86vh] object-contain rounded-xl border border-stone-800 bg-white"
        />
      </div>
    </div>,
    document.body
  );

/* ============================================================================
 * 1. OVERVIEW PAGE
 * ========================================================================== */
export const EfbOverviewPage: React.FC<{
  data: KneeboardDataPayload;
  tocEntries: EfbTocEntry[];
  onSelectPage: (pageId: string) => void;
}> = ({ data, tocEntries, onSelectPage }) => {
  const metrics = data.route_metrics || {
    total_distance_nm: 0,
    total_distance_km: 0,
    avg_speed_kts: 350,
    ete_formatted: '00h 00m',
    max_altitude_ft: 0,
    sequence_counts: {},
  };
  const seqEntries = Object.entries(metrics.sequence_counts || {});
  const points = data.points || [];
  const diverts = data.diverts || [];

  const descriptionHtml = useMemo(
    () => (data.description_html ? sanitizeRichHtml(data.description_html) : ''),
    [data.description_html]
  );
  const remarksHtml = useMemo(
    () => (data.remarks_html ? sanitizeRichHtml(data.remarks_html) : ''),
    [data.remarks_html]
  );

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`${data.flight_rules || 'VFR'} Flight Plan`}
        badgeClass={rulesBadgeClass(data.flight_rules)}
        title={`Flight Plan Summary · ${data.callsign}`}
        subtitle={
          <>
            <span>
              Campaign: <strong className="text-stone-200">{data.campaign_name}</strong>
            </span>
            {data.theatre_name && (
              <span>
                &middot; Theatre: <strong className="text-stone-200">{data.theatre_name}</strong>
              </span>
            )}
            {data.squadron_name && (
              <span>
                &middot; Squadron: <strong className="text-stone-200">{data.squadron_name}</strong>
              </span>
            )}
            {data.airframe_name && (
              <span>
                &middot; Airframe: <strong className="text-stone-200">{data.airframe_name}</strong>
              </span>
            )}
          </>
        }
        icon={<Compass className="w-6 h-6 text-amber-400" weight="duotone" />}
        data={data}
      />

      {/* Specifications */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
          Flight Plan Specifications &amp; Aircraft Configuration
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <EfbInfoTile
            label="Home Plate (Departure)"
            value={data.departure_airfield || 'N/A'}
            valueClass="text-sky-300"
          />
          <EfbInfoTile
            label="Launch Time"
            value={data.launch_time || 'TBD'}
            valueClass="text-amber-300"
            mono
          />
          <EfbInfoTile
            label="Final Recovery (Destination)"
            value={data.destination_airfield || data.departure_airfield || 'N/A'}
            valueClass="text-indigo-300"
          />
          <EfbInfoTile
            label="Flight Rules"
            value={
              <span
                className={`inline-block px-2.5 py-0.5 rounded-lg border font-mono text-sm font-bold ${rulesBadgeClass(
                  data.flight_rules
                )}`}
              >
                {data.flight_rules || 'VFR'}
              </span>
            }
          />
          <EfbInfoTile label="Assigned Callsign" value={data.callsign} />
          <EfbInfoTile
            label="Flight Plan Airframe"
            value={data.airframe_name || 'Standard Aircraft'}
            valueClass="text-sky-300"
          />
          <EfbInfoTile label="Operating Theatre" value={data.theatre_name || '—'} />
          <EfbInfoTile
            label="Flight Fuel State"
            value={data.formatted_fuel || 'Standard'}
            valueClass="text-amber-300"
            mono
          />
        </div>

        {data.loadout ? (
          <div className="rounded-xl bg-stone-950/85 border border-stone-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 shrink-0">
              Stores &amp; Loadout
            </span>
            <span className="font-mono text-sm text-stone-100 break-words">{data.loadout}</span>
          </div>
        ) : null}
      </section>

      {/* Route Metrics */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
          Route Profile, {data.is_f14 ? 'Plans' : 'Sequences'} &amp; Tactical Navigation Metrics
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <EfbInfoTile
            label="Total Route Distance"
            value={`${metrics.total_distance_nm} NM`}
            valueClass="text-sky-300"
            mono
            sub={`${metrics.total_distance_km} km`}
          />
          <EfbInfoTile
            label="Est. Time Enroute (ETE)"
            value={metrics.ete_formatted}
            valueClass="text-amber-300"
            mono
            sub={`@ ${metrics.avg_speed_kts} kts`}
          />
          <EfbInfoTile
            label="Max Planned Altitude"
            value={
              metrics.max_altitude_ft > 0
                ? `${fmtNum(metrics.max_altitude_ft)} ft MSL`
                : 'As Tasked'
            }
            mono
          />
          <EfbInfoTile
            label={`${data.is_f14 ? 'Plans' : 'Sequences'} & Waypoints`}
            value={`${seqEntries.length > 0 ? seqEntries.length : 1} ${
              data.is_f14 ? (seqEntries.length === 1 ? 'Plan' : 'Plans') : 'Seq'
            } · ${points.length} WPs`}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl bg-stone-950/85 border border-stone-800 p-3.5 space-y-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-stone-400">
              {data.is_f14 ? 'Plan Breakdown' : 'Sequence Breakdown'}
            </div>
            <div className="flex flex-wrap gap-2">
              {seqEntries.length > 0 ? (
                seqEntries.map(([seqKey, count]) => (
                  <span
                    key={seqKey}
                    className={`px-2.5 py-1 rounded-lg border font-mono text-xs font-bold ${seqBadgeClass(
                      Number(seqKey)
                    )}`}
                  >
                    {data.is_f14 ? 'PLAN' : 'SEQ'} {seqKey}: {count} WPs
                  </span>
                ))
              ) : (
                <span className="text-sm text-stone-400">
                  Standard {data.is_f14 ? 'Plan 1' : 'Sequence 1'}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-stone-950/85 border border-stone-800 p-3.5 space-y-2">
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-stone-400">
              Designated Divert / Recovery Airfields
            </div>
            <div className="flex flex-wrap gap-2">
              {diverts.length > 0 ? (
                diverts.map((div, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg border border-amber-500/40 bg-amber-500/15 font-mono text-xs font-bold text-amber-300"
                  >
                    {div.name || 'Divert'}
                    {div.code || div.icao ? ` (${div.code || div.icao})` : ''}
                    {div.tacan ? ` TCN:${div.tacan}` : ''}
                  </span>
                ))
              ) : (
                <span className="text-sm text-stone-400 italic">Home Plate Recovery Only</span>
              )}
            </div>
          </div>
        </div>
      </section>

      {descriptionHtml ? (
        <EfbCalloutCard title="Tactical Description & Mission Overview">
          <div className={EFB_PROSE_CLASSES} dangerouslySetInnerHTML={{ __html: descriptionHtml }} />
        </EfbCalloutCard>
      ) : null}

      {remarksHtml ? (
        <EfbCalloutCard
          title="Pilot Remarks, Special Instructions & Constraints"
          accentClass="text-amber-300"
          borderClass="border-l-amber-400"
        >
          <div className={EFB_PROSE_CLASSES} dangerouslySetInnerHTML={{ __html: remarksHtml }} />
        </EfbCalloutCard>
      ) : null}

      {/* Interactive Table of Contents */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800 flex items-center gap-2">
          <ListBullets className="w-5 h-5 text-amber-400" weight="duotone" />
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Table of Contents &amp; EFB Index
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/70 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-2.5 w-24 text-center">Page</th>
                <th className="px-4 py-2.5">Section &amp; Topic</th>
                <th className="px-4 py-2.5">Contents &amp; Operational Scope</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {tocEntries.map((entry) => (
                <tr
                  key={entry.id}
                  onClick={() => onSelectPage(entry.id)}
                  className="hover:bg-stone-800/60 transition cursor-pointer"
                >
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md bg-stone-950 border border-stone-800 font-mono text-xs font-bold ${
                        entry.accentClass || 'text-amber-300'
                      }`}
                    >
                      P{entry.pageNumber}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-display font-bold text-stone-100">
                    {entry.title}
                  </td>
                  <td className="px-4 py-3 text-stone-400">{entry.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 2. ROUTE PAGE
 * ========================================================================== */
export const EfbRoutePage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const { copiedKey, copy } = useCopyState();
  const points = data.points || [];
  const lantirnPoints = data.lantirn_points || [];
  const diverts = data.diverts || [];

  const seqValues = useMemo(() => {
    const set = new Set<number>();
    points.forEach((p) => {
      if (!p.is_divert && Number.isFinite(Number(p.resolved_sequence))) {
        set.add(Number(p.resolved_sequence));
      }
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [points]);

  const hasDivertPts = points.some((p) => p.is_divert);
  const [seqFilter, setSeqFilter] = useState<'all' | 'divert' | number>('all');

  const visiblePoints = useMemo(() => {
    return points
      .map((pt, idx) => ({ pt, idx }))
      .filter(({ pt }) => {
        if (seqFilter === 'all') return true;
        if (seqFilter === 'divert') return Boolean(pt.is_divert);
        return !pt.is_divert && Number(pt.resolved_sequence) === seqFilter;
      });
  }, [points, seqFilter]);

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`${points.length} Waypoints`}
        badgeClass={rulesBadgeClass(data.flight_rules)}
        title={`${data.is_f14 ? 'Route Plans' : 'Route Sequences'} · ${data.callsign}`}
        subtitle={
          <>
            <span>Navigation Route &amp; Waypoints</span>
            {data.route_metrics?.total_distance_nm ? (
              <span>
                &middot;{' '}
                <strong className="text-stone-200">
                  {data.route_metrics.total_distance_nm} NM
                </strong>{' '}
                ({data.route_metrics.total_distance_km} km)
              </span>
            ) : null}
            {data.route_metrics?.ete_formatted ? (
              <span>
                &middot; ETE{' '}
                <strong className="text-amber-300">{data.route_metrics.ete_formatted}</strong>
              </span>
            ) : null}
          </>
        }
        icon={<Path className="w-6 h-6 text-sky-400" weight="duotone" />}
        data={data}
      />

      {/* Sequence Filter Bar */}
      {(seqValues.length > 1 || hasDivertPts) && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSeqFilter('all')}
            className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition cursor-pointer ${
              seqFilter === 'all'
                ? 'bg-amber-500 text-stone-950 border-amber-400'
                : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
            }`}
          >
            ALL ({points.length})
          </button>
          {seqValues.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSeqFilter(s)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition cursor-pointer ${
                seqFilter === s
                  ? 'bg-sky-500 text-stone-950 border-sky-400'
                  : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
              }`}
            >
              {data.is_f14 ? 'PLAN' : 'SEQ'} {s} (
              {points.filter((p) => !p.is_divert && Number(p.resolved_sequence) === s).length})
            </button>
          ))}
          {hasDivertPts && (
            <button
              type="button"
              onClick={() => setSeqFilter('divert')}
              className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition cursor-pointer ${
                seqFilter === 'divert'
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-900 border-stone-800 text-amber-300 hover:border-amber-500/50'
              }`}
            >
              DIVERTS ({points.filter((p) => p.is_divert).length})
            </button>
          )}
        </div>
      )}

      {/* Waypoints Table */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between gap-2">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Navigation Waypoints ({visiblePoints.length})
          </h2>
          <span className="text-xs text-stone-400">Click any coordinate or MGRS to copy</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-3 py-3 text-center w-12">#</th>
                <th className="px-3 py-3 text-center w-24">{data.is_f14 ? 'Plan' : 'Seq'}</th>
                <th className="px-4 py-3">Waypoint Name</th>
                <th className="px-3 py-3 whitespace-nowrap">{data.coord_label}</th>
                <th className="px-3 py-3 whitespace-nowrap">MGRS</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Alt</th>
                <th className="px-3 py-3 text-right whitespace-nowrap">Speed</th>
                <th className="px-3 py-3 text-center whitespace-nowrap">TOT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {visiblePoints.length > 0 ? (
                visiblePoints.map(({ pt, idx }) => (
                  <tr
                    key={idx}
                    className={
                      pt.is_divert
                        ? 'bg-amber-500/10 hover:bg-amber-500/15'
                        : 'hover:bg-stone-800/40'
                    }
                  >
                    <td className="px-3 py-3 text-center font-mono font-bold text-sky-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {pt.is_divert ? (
                        <span className="inline-block px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/20 font-mono text-xs font-bold text-amber-300">
                          DIVERT
                        </span>
                      ) : (
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border font-mono text-xs font-bold whitespace-nowrap ${seqBadgeClass(
                            pt.resolved_sequence
                          )}`}
                        >
                          {data.is_f14 ? 'PLAN' : 'SEQ'} {pt.resolved_sequence}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-stone-100">{pt.display_name}</div>
                      {pt.remarks ? (
                        <div className="text-xs text-stone-400 italic mt-0.5">{pt.remarks}</div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <EfbCopyChip
                        value={pt.formatted_coord}
                        label="coordinate"
                        isCopied={copiedKey === `wp-coord-${idx}`}
                        onCopy={() => copy(`wp-coord-${idx}`, pt.formatted_coord)}
                        className="text-stone-200"
                      />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {pt.mgrs ? (
                        <EfbCopyChip
                          value={pt.mgrs}
                          label="MGRS"
                          isCopied={copiedKey === `wp-mgrs-${idx}`}
                          onCopy={() => copy(`wp-mgrs-${idx}`, pt.mgrs!)}
                          className="text-amber-200 font-bold"
                        />
                      ) : (
                        <span className="text-stone-500 font-mono">---</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-stone-200 whitespace-nowrap">
                      {pt.alt ? `${fmtNum(pt.alt)} ft` : '---'}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-stone-200 whitespace-nowrap">
                      {pt.speed ? `${pt.speed} kts` : '---'}
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-bold text-emerald-300 whitespace-nowrap">
                      {pt.tot ? `M+${pt.tot}` : '---'}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-stone-500 italic">
                    No navigation waypoints defined.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* F-14 LANTIRN Points */}
      {data.is_f14 && lantirnPoints.length > 0 && (
        <section className="rounded-2xl border border-purple-500/35 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-purple-300">
              LANTIRN Designation Targets (F-14BU Cartridge Additional Points)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-3 py-3 text-center w-12">#</th>
                  <th className="px-3 py-3 text-center">Plan</th>
                  <th className="px-4 py-3">Target / Designation</th>
                  <th className="px-3 py-3 whitespace-nowrap">{data.coord_label}</th>
                  <th className="px-3 py-3 whitespace-nowrap">MGRS</th>
                  <th className="px-3 py-3 text-right">Elev</th>
                  <th className="px-3 py-3 text-center">Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {lantirnPoints.map((lp, idx) => (
                  <tr key={idx} className="bg-purple-500/5 hover:bg-purple-500/10">
                    <td className="px-3 py-3 text-center font-mono font-bold text-purple-300">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md border border-purple-500/40 bg-purple-500/20 font-mono text-xs font-bold text-purple-200">
                        PLAN {lp.resolved_sequence}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-purple-200">{lp.display_name}</td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <EfbCopyChip
                        value={lp.formatted_coord}
                        isCopied={copiedKey === `lp-coord-${idx}`}
                        onCopy={() => copy(`lp-coord-${idx}`, lp.formatted_coord)}
                        className="text-stone-200"
                      />
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {lp.mgrs ? (
                        <EfbCopyChip
                          value={lp.mgrs}
                          isCopied={copiedKey === `lp-mgrs-${idx}`}
                          onCopy={() => copy(`lp-mgrs-${idx}`, lp.mgrs!)}
                          className="text-purple-200 font-bold"
                        />
                      ) : (
                        <span className="text-stone-500 font-mono">---</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold text-stone-200">
                      {lp.alt ? `${fmtNum(lp.alt)} ft` : '---'}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 font-mono text-xs font-bold text-purple-200">
                        LANTIRN
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Recovery & Divert Airfields */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Recovery &amp; Divert Airfields (Home Plate &amp; Alternates)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">Airfield / Station</th>
                <th className="px-3 py-3 text-center">Type</th>
                <th className="px-3 py-3">ICAO / Elev</th>
                <th className="px-3 py-3 text-center">TACAN</th>
                <th className="px-3 py-3">ATC / Tower Freq</th>
                <th className="px-4 py-3">Remarks &amp; Runways</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {data.departure_airfield && (
                <tr className="hover:bg-stone-800/40">
                  <td className="px-4 py-3 font-bold text-sky-300">{data.departure_airfield}</td>
                  <td className="px-3 py-3 text-center">
                    <span className="px-2 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/20 font-mono text-xs font-bold text-sky-300">
                      HOME PLATE
                    </span>
                  </td>
                  <td className="px-3 py-3 text-stone-400">Primary Launch Base</td>
                  <td className="px-3 py-3 text-center text-stone-500">—</td>
                  <td className="px-3 py-3 font-mono text-sky-300">Check Tower Net</td>
                  <td className="px-4 py-3 text-stone-400">Departure runway in effect</td>
                </tr>
              )}
              {data.destination_airfield &&
                data.destination_airfield !== data.departure_airfield && (
                  <tr className="hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-bold text-indigo-300">
                      {data.destination_airfield}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md border border-indigo-500/40 bg-indigo-500/20 font-mono text-xs font-bold text-indigo-300">
                        DESTINATION
                      </span>
                    </td>
                    <td className="px-3 py-3 text-stone-400">Primary Recovery Field</td>
                    <td className="px-3 py-3 text-center text-stone-500">—</td>
                    <td className="px-3 py-3 font-mono text-sky-300">Check Tower Net</td>
                    <td className="px-4 py-3 text-stone-400">Destination recovery runway</td>
                  </tr>
                )}
              {diverts.map((div, dIdx) => {
                const elev = div.elevation || div.alt;
                const rwyStr = formatDivertRunways(div.runways);
                return (
                  <tr key={dIdx} className="hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-bold text-stone-100">
                      {div.name || 'Divert Airfield'}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md border border-amber-500/40 bg-amber-500/20 font-mono text-xs font-bold text-amber-300">
                        DIVERT
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-stone-200">
                      <strong>{div.code || div.icao || '---'}</strong>
                      {elev ? ` (${elev} ft)` : ''}
                    </td>
                    <td className="px-3 py-3 text-center">
                      {div.tacan ? (
                        <span className="px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/20 font-mono text-xs font-bold text-emerald-300">
                          {div.tacan}
                        </span>
                      ) : (
                        <span className="text-stone-500">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-sky-300">
                      {formatDivertFreqs(div.frequencies)}
                    </td>
                    <td className="px-4 py-3 text-stone-400">
                      {rwyStr || div.notes || 'Alternate Recovery Field'}
                    </td>
                  </tr>
                );
              })}
              {!data.departure_airfield && !data.destination_airfield && diverts.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-stone-500 italic">
                    No specific Home Plate or Divert Airfields designated.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 3. TARGETS PAGE
 * ========================================================================== */
export const EfbTargetsPage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const { copiedKey, copy } = useCopyState();
  const targets = data.target_points || [];

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge="Strike Targets"
        badgeClass="bg-rose-500/20 text-rose-300 border-rose-500/40"
        title={`Target Points & Weapons Delivery · ${data.callsign}`}
        subtitle={
          <>
            <span>{data.campaign_name}</span>
            {data.theatre_name && <span>&middot; {data.theatre_name}</span>}
            {data.airframe_name && <span>&middot; {data.airframe_name}</span>}
          </>
        }
        icon={<Target className="w-6 h-6 text-rose-400" weight="duotone" />}
        data={data}
        rightMetaLabel="Targets"
        rightMetaValue={String(targets.length)}
      />

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-rose-400">
            Designated Ground Target Points &amp; Precision Release Parameters
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-3 py-3 text-center w-12">#</th>
                <th className="px-4 py-3">Target Name</th>
                <th className="px-3 py-3 text-center">Weapon</th>
                <th className="px-3 py-3 text-center">Station</th>
                <th className="px-3 py-3 whitespace-nowrap">{data.coord_label} (LLDM)</th>
                <th className="px-3 py-3 whitespace-nowrap">MGRS</th>
                <th className="px-3 py-3 text-right">Elev</th>
                <th className="px-3 py-3 text-right">Drop Alt</th>
                <th className="px-3 py-3 text-center">Atk Hdg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {targets.map((tgt, idx) => (
                <tr key={idx} className="bg-rose-500/5 hover:bg-rose-500/10">
                  <td className="px-3 py-3 text-center font-mono font-bold text-rose-400">
                    {idx + 1}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-bold text-rose-200">{tgt.display_name}</div>
                    {tgt.remarks ? (
                      <div className="text-xs text-stone-400 italic mt-0.5">{tgt.remarks}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/20 font-mono text-xs font-bold text-sky-200 whitespace-nowrap">
                      {tgt.weapon}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-md border border-purple-500/40 bg-purple-500/20 font-mono text-xs font-bold text-purple-200 whitespace-nowrap">
                      {tgt.station_label}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <EfbCopyChip
                      value={tgt.ddm}
                      isCopied={copiedKey === `tgt-ddm-${idx}`}
                      onCopy={() => copy(`tgt-ddm-${idx}`, tgt.ddm)}
                      className="text-stone-200"
                    />
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {tgt.mgrs ? (
                      <EfbCopyChip
                        value={tgt.mgrs}
                        isCopied={copiedKey === `tgt-mgrs-${idx}`}
                        onCopy={() => copy(`tgt-mgrs-${idx}`, tgt.mgrs!)}
                        className="text-amber-200 font-bold"
                      />
                    ) : (
                      <span className="text-stone-500 font-mono">---</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-semibold text-stone-200 whitespace-nowrap">
                    {tgt.elev != null ? `${fmtNum(tgt.elev)} ft` : '---'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono font-bold text-sky-300 whitespace-nowrap">
                    {tgt.drop_alt != null ? `${fmtNum(tgt.drop_alt)} ft` : '---'}
                  </td>
                  <td className="px-3 py-3 text-center font-mono font-bold text-amber-300 whitespace-nowrap">
                    {tgt.attack_heading != null ? `${tgt.attack_heading}°` : '---'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <EfbCalloutCard
        title="Air-to-Ground Tactical Delivery Guidance"
        accentClass="text-rose-300"
        borderClass="border-l-rose-500"
      >
        <p>
          &bull; <strong>JDAM / Precision Release:</strong> Verify aircraft system alignment
          (GPS/INS quality) prior to IP ingress. Release within designated Launch Acceptability
          Region (LAR).
        </p>
        <p>
          &bull; <strong>Target Coordinates:</strong> Confirm Target Elevation against terrain
          contour chart before terminal weapon consent. Cross-check MGRS and Lat/Long coordinates.
        </p>
        {data.is_f14 && (
          <p>
            &bull; <strong>F-14 Tomcat Station Assignment:</strong> Targets mapped to belly
            stations 3 &amp; 6 (Forward) or 4 &amp; 5 (Aft) sync directly to DTC cartridge memory
            registers.
          </p>
        )}
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 4. LOADOUT PAGE
 * ========================================================================== */
export const EfbLoadoutPage: React.FC<{
  data: KneeboardDataPayload;
  airframe?: FlightPlanDetail['airframe'] | null;
  apiBaseUrl?: string;
}> = ({ data, airframe, apiBaseUrl }) => {
  const [hoveredStation, setHoveredStation] = useState<string | number | null>(null);
  const [focusedStation, setFocusedStation] = useState<string | number | null>(null);

  const stations = useMemo(() => data.detailed_stations || [], [data.detailed_stations]);

  const normalizedStations = useMemo(
    () =>
      stations.map((sta, idx) => ({
        ...sta,
        number: sta.number ?? sta.short_name ?? idx + 1,
        pylon_x: sta.pylon_x ?? 500,
        pylon_y: sta.pylon_y ?? 170,
      })),
    [stations]
  );

  const pylonNormal = useMemo(
    () => getPylonSvgPaths(normalizedStations, hoveredStation, focusedStation, false),
    [normalizedStations, hoveredStation, focusedStation]
  );
  const pylonHighlight = useMemo(
    () => getPylonSvgPaths(normalizedStations, hoveredStation, focusedStation, true),
    [normalizedStations, hoveredStation, focusedStation]
  );

  const schematicImageSrc = useMemo(() => {
    if (data.loadout_image_base64) return data.loadout_image_base64;
    if (stations.length === 0) return null;
    const afFallback =
      airframe ||
      (data.airframe_name
        ? {
            id: 0,
            name: data.airframe_name,
            abbreviation: '',
            dcs_entity: '',
            is_dtc_compatible: false,
          }
        : null);
    return getAirframeLoadoutImageUrl(null, getAirframeKey(afFallback), apiBaseUrl || '');
  }, [airframe, apiBaseUrl, data.airframe_name, data.loadout_image_base64, stations.length]);

  const getStationFlags = (sta: (typeof normalizedStations)[number]) => {
    const isClean = Boolean(sta.is_clean) || !sta.store_name || sta.store_name === 'Clean / Empty';
    const isUnlimited =
      Boolean(data.departure_warehouse?.is_unlimited) ||
      sta.stock_status?.badge === 'badge-unlimited';
    const isOutOfStock =
      !isClean &&
      !isUnlimited &&
      (sta.stock_status?.available === false || sta.stock_status?.badge === 'badge-out-of-stock');
    return { isClean, isUnlimited, isOutOfStock };
  };

  const depletedStations = useMemo(
    () =>
      normalizedStations.filter((sta) => {
        const { isOutOfStock } = getStationFlags(sta);
        return isOutOfStock;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [normalizedStations, data.departure_warehouse?.is_unlimited]
  );

  const depAirfieldLabel = data.departure_warehouse?.resolved_airbase || data.departure_airfield;

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`${data.flight_rules || 'VFR'} Loadout`}
        badgeClass={rulesBadgeClass(data.flight_rules)}
        title={`Stores, Ordnance & Weapons Loadout · ${data.callsign}`}
        subtitle={
          <>
            <span>
              Airframe:{' '}
              <strong className="text-stone-200">{data.airframe_name || 'Standard Aircraft'}</strong>
            </span>
            <span>
              &middot; Departure:{' '}
              <strong className="text-stone-200">{data.departure_airfield || 'Home Plate'}</strong>
            </span>
          </>
        }
        icon={<Crosshair className="w-6 h-6 text-amber-400" weight="duotone" />}
        data={data}
      />

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
          Aircraft Configuration, Gun &amp; Countermeasures
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <EfbInfoTile
            label="Assigned Airframe"
            value={data.airframe_name || 'Aircraft'}
            valueClass="text-sky-300"
          />
          <EfbInfoTile
            label="Gun & Ammunition"
            value={data.gun_loadout || 'Not specified'}
          />
          <EfbInfoTile
            label="Countermeasures"
            value={data.countermeasures_loadout || 'Not specified'}
            valueClass="text-purple-300"
          />
          <EfbInfoTile
            label="Planned Fuel State"
            value={data.formatted_fuel || 'Standard'}
            valueClass="text-amber-300"
            mono
          />
        </div>
        <div className="rounded-xl bg-stone-950/85 border border-stone-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 shrink-0">
            Compiled Stores
          </span>
          <span className="font-mono text-sm text-stone-100 break-words">
            {data.loadout || 'Clean Configuration'}
          </span>
        </div>
      </section>

      {/* Interactive Aircraft Silhouette Schematic, Connector Lines & Station Boxes */}
      {normalizedStations.length > 0 ? (
        <section
          className="rounded-2xl border border-stone-800 p-4 sm:p-5 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)] overflow-x-auto"
          style={RIBBON_RACK_FELT_STYLE}
        >
          <div className="min-w-[640px] w-full space-y-2.5">
            <div className="relative w-full aspect-[4/1] flex items-center justify-center">
              {schematicImageSrc ? (
                <img
                  src={schematicImageSrc}
                  alt="Aircraft Loadout"
                  className="w-full h-full object-contain select-none pointer-events-none"
                  style={{ filter: 'brightness(1.35) drop-shadow(0 0 10px rgba(253, 230, 190, 0.35))' }}
                  draggable={false}
                />
              ) : null}
              <svg
                viewBox="0 0 1000 250"
                className="absolute inset-0 w-full h-full pointer-events-none select-none"
                preserveAspectRatio="none"
              >
                <path
                  d={pylonNormal.lines}
                  fill="none"
                  stroke="rgba(245, 158, 11, 0.7)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                <path d={pylonHighlight.lines} fill="none" stroke="#f59e0b" strokeWidth="2.5" />
                <path d={pylonNormal.dots} fill="#f59e0b" stroke="#000000" strokeWidth="1" />
                <path d={pylonHighlight.dots} fill="#fef08a" stroke="#f59e0b" strokeWidth="1.5" />
              </svg>
            </div>

            <div
              className="grid gap-1.5 select-none"
              style={{
                gridTemplateColumns: `repeat(${normalizedStations.length}, minmax(0, 1fr))`,
              }}
            >
              {normalizedStations.map((sta, idx) => {
                const staNum = String(sta.number ?? sta.short_name ?? idx + 1);
                const { isClean, isOutOfStock } = getStationFlags(sta);
                const active =
                  String(focusedStation) === staNum || String(hoveredStation) === staNum;

                return (
                  <button
                    key={`pylon-${staNum}`}
                    type="button"
                    onClick={() => {
                      setFocusedStation((prev) => (String(prev) === staNum ? null : staNum));
                      document
                        .getElementById(`efb-loadout-sta-row-${staNum}`)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                    onMouseEnter={() => setHoveredStation(staNum)}
                    onMouseLeave={() => setHoveredStation(null)}
                    title={`STA ${staNum} (${sta.short_name || sta.name || `Station ${staNum}`}): ${isClean ? 'Clean / Empty' : sta.store_name}`}
                    className={`flex flex-col items-center justify-between p-1.5 rounded-lg border text-center transition-all cursor-pointer group min-h-[58px] ${
                      active
                        ? 'bg-amber-950/40 border-amber-400 ring-1 ring-amber-400 shadow-sm'
                        : isOutOfStock
                          ? 'bg-amber-950/20 border-amber-600/70 hover:border-amber-400'
                          : !isClean
                            ? 'bg-stone-900 border-stone-700 hover:border-stone-500'
                            : 'bg-stone-900/80 border-stone-700/70 hover:border-stone-600'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        active
                          ? 'bg-amber-400 text-stone-950'
                          : 'bg-stone-950 text-stone-400 group-hover:text-stone-200'
                      }`}
                    >
                      {staNum}
                    </span>

                    <div className="py-0.5 w-full truncate">
                      {isClean ? (
                        <span className="text-xs text-stone-400 italic">Empty</span>
                      ) : (
                        <span
                          className={`text-xs font-bold truncate block ${
                            isOutOfStock ? 'text-amber-400' : 'text-stone-200'
                          }`}
                        >
                          {sta.store_name}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center justify-center">
                      {!isClean ? (
                        <span
                          className={`size-1.5 rounded-full ${
                            isOutOfStock ? 'bg-amber-400 animate-pulse' : 'bg-emerald-400'
                          }`}
                        />
                      ) : (
                        <span className="size-1.5 rounded-full bg-stone-700" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : data.loadout_image_base64 ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 flex items-center justify-center shadow-lg">
          <img
            src={data.loadout_image_base64}
            alt="Aircraft Loadout Diagram"
            className="max-h-72 w-auto max-w-full object-contain rounded-lg"
          />
        </div>
      ) : null}

      {/* Departure Warehouse Status Bar & Depleted Advisory */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-stone-950/80 border border-stone-800 text-xs sm:text-sm">
          {depAirfieldLabel ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`size-2 rounded-full shrink-0 ${
                  data.departure_warehouse?.is_unlimited ? 'bg-sky-400' : 'bg-emerald-400'
                }`}
              />
              <span className="text-stone-400">Departure Base:</span>
              <span className="font-bold text-white font-mono">{depAirfieldLabel}</span>
              <span className="text-xs text-stone-500">
                {data.departure_warehouse?.is_unlimited
                  ? '(Unlimited Stock)'
                  : '(Warehouse Monitored)'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-stone-400">
              <Info className="size-4 text-sky-400 shrink-0" weight="duotone" />
              <span>No departure airfield assigned for warehouse munitions verification.</span>
            </div>
          )}
        </div>

        {depletedStations.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-500/50 text-amber-200 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-400">
              <Warning className="size-4 shrink-0" weight="duotone" />
              <span>
                Advisory: Depleted Ordnance at Departure Airfield
                {depAirfieldLabel ? ` (${depAirfieldLabel})` : ''}
              </span>
            </div>
            <p className="text-xs text-amber-300/90 leading-snug">
              The following assigned munitions were out of stock at the departure airbase when this
              briefing was generated.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {depletedStations.map((sta, idx) => {
                const staLabel = sta.short_name || `STA ${sta.number ?? idx + 1}`;
                return (
                  <span
                    key={`dep-${staLabel}-${idx}`}
                    className="px-2 py-0.5 rounded bg-amber-900/60 border border-amber-600/50 text-[11px] font-mono text-amber-200"
                  >
                    {staLabel}: {sta.store_name}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Flight-Planner-Style Stations List */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-4 sm:p-5 space-y-2 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Pylon / Station Loadout &amp; Departure Base Logistics Stock
          </h2>
          {normalizedStations.length > 0 ? (
            <span className="text-xs text-stone-400">
              Hover or click a station to trace its pylon
            </span>
          ) : null}
        </div>

        {normalizedStations.length > 0 ? (
          <div className="space-y-2 pt-1">
            {normalizedStations.map((sta, idx) => {
              const staNum = String(sta.number ?? sta.short_name ?? idx + 1);
              const { isClean, isUnlimited, isOutOfStock } = getStationFlags(sta);
              const isFocused = String(focusedStation) === staNum;

              return (
                <div
                  key={`row-${staNum}`}
                  id={`efb-loadout-sta-row-${staNum}`}
                  onMouseEnter={() => setHoveredStation(staNum)}
                  onMouseLeave={() => setHoveredStation(null)}
                  onClick={() =>
                    setFocusedStation((prev) => (String(prev) === staNum ? null : staNum))
                  }
                  className={`grid grid-cols-12 gap-3 p-3 rounded-xl bg-stone-950/55 border items-center transition-all scroll-mt-4 cursor-pointer ${
                    isFocused
                      ? 'ring-2 ring-amber-400 border-amber-400 bg-amber-950/20'
                      : isOutOfStock
                        ? 'border-amber-500/60 bg-amber-950/15'
                        : 'border-stone-800 hover:border-stone-700'
                  }`}
                >
                  <div className="col-span-12 sm:col-span-4 flex flex-col min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-stone-950 font-mono font-bold text-amber-400 text-xs border border-stone-800 shrink-0">
                        STA {staNum}
                      </span>
                      <span className="font-bold text-stone-200 text-sm truncate">
                        {sta.name || `Station ${staNum}`}
                      </span>
                    </div>
                    <div className="text-xs text-stone-500 capitalize pl-0.5 mt-0.5">
                      {sta.type || 'pylon'}
                      {sta.side ? ` (${sta.side})` : ''}
                    </div>
                  </div>

                  <div className="col-span-12 sm:col-span-8 flex flex-col gap-1.5 min-w-0">
                    <div className="w-full rounded-lg border border-stone-800 bg-stone-950 px-3 py-2 text-sm flex items-center justify-between gap-2 min-h-[38px]">
                      <span
                        className={`truncate ${
                          isClean ? 'text-stone-500 italic' : 'text-stone-100 font-semibold'
                        }`}
                      >
                        {isClean ? '-- Empty / Clean --' : sta.store_name}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 font-mono text-[11px] text-stone-400 shrink-0">
                        {sta.category || (isClean ? 'Clean' : 'Store')}
                      </span>
                    </div>

                    <div className="flex items-center justify-between px-1 text-xs">
                      {isClean ? (
                        <span className="text-stone-500">Station Clean</span>
                      ) : isUnlimited ? (
                        <span className="text-stone-400">
                          Stock: <strong className="text-sky-300">Unlimited</strong>
                        </span>
                      ) : !isOutOfStock ? (
                        <span className="text-emerald-400 tabular-nums font-semibold">
                          ✓{' '}
                          {sta.stock_status?.quantity != null
                            ? `${sta.stock_status.quantity} in stock`
                            : sta.stock_status?.label || 'In stock'}
                          {depAirfieldLabel ? ` at ${depAirfieldLabel}` : ''}
                        </span>
                      ) : (
                        <span className="text-amber-400 tabular-nums font-bold">
                          ⚠️ 0 in stock{depAirfieldLabel ? ` at ${depAirfieldLabel}` : ''} (Depleted)
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="px-4 py-8 text-center text-stone-500 italic text-sm">
            No detailed station configuration available for this airframe.
          </div>
        )}
      </section>

      <EfbCalloutCard
        title="Departure Base Logistics & Warehouse Verification"
        accentClass="text-emerald-300"
        borderClass="border-l-emerald-500"
      >
        <p>
          &bull; <strong>Airbase:</strong>{' '}
          {data.departure_warehouse?.resolved_airbase || data.departure_airfield || 'Departure Field'}{' '}
          &mdash;{' '}
          {data.departure_warehouse?.is_unlimited
            ? 'All stores verified UNLIMITED inventory.'
            : 'Stock availability cross-referenced with DCS server airbase warehouse inventory.'}
        </p>
        <p>
          &bull; Verify gross weight, asymmetric drag index, and center-of-gravity limitations prior
          to catapult launch or takeoff roll.
        </p>
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 5. CMDS PAGE
 * ========================================================================== */
export const EfbCmdsPage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const cmds = data.cmds_settings || {};
  const cmdsType = cmds.type || (data.is_f16 ? 'F_16C' : data.is_f14 ? 'F_14BU' : 'FA_18C');
  const bingo = cmds.bingo || {};
  const autoPrograms = Object.entries(cmds.auto_programs || {});
  const programs = Object.entries(cmds.programs || {});
  const delaySec = cmds.delay_between_programs;

  const programsHeading =
    cmdsType === 'F_16C'
      ? 'F-16CM Countermeasure Programs (MAN 1-6 / AUTO 1-3 / BYPASS)'
      : cmdsType === 'FA_18C'
        ? 'F/A-18C Dispenser Programs (MAN 1-6 / AUTO 1-3 / BYPASS)'
        : 'F-14B(U) AN/ALE-47 Countermeasure Programs (PROG 1-8)';

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge="EW / CMDS"
        badgeClass="bg-purple-500/20 text-purple-300 border-purple-500/40"
        title={`CMDS & Electronic Warfare · ${data.callsign}`}
        subtitle={
          <>
            <span>Countermeasure Programs, Bingo Reserves &amp; Threat Responses</span>
            {data.airframe_name && <span>&middot; {data.airframe_name}</span>}
          </>
        }
        icon={<ShieldCheck className="w-6 h-6 text-purple-400" weight="duotone" />}
        data={data}
      />

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-purple-300">
          CMDS System Specifications &amp; Bingo Reserves
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <EfbInfoTile
            label="Chaff Bingo Reserve"
            value={bingo.ChaffNum != null ? `${bingo.ChaffNum} Chaff` : '10 Chaff (Default)'}
            valueClass="text-sky-300"
            mono
          />
          <EfbInfoTile
            label="Flare Bingo Reserve"
            value={bingo.FlaresNum != null ? `${bingo.FlaresNum} Flares` : '10 Flares (Default)'}
            valueClass="text-amber-300"
            mono
          />
          {cmdsType === 'F_16C' ? (
            <>
              <EfbInfoTile
                label="Audio Feedback"
                value={bingo.FDBK ? 'ENABLED (FDBK)' : 'DISABLED'}
                valueClass={bingo.FDBK ? 'text-emerald-300' : 'text-rose-300'}
              />
              <EfbInfoTile
                label="REQCTR"
                value={bingo.REQCTR ? 'ENABLED' : 'OFF'}
                valueClass={bingo.REQCTR ? 'text-emerald-300' : 'text-rose-300'}
              />
              <EfbInfoTile
                label="Inter-Program Delay"
                value={`${delaySec != null ? delaySec : 2} sec`}
                valueClass="text-purple-300"
                mono
              />
            </>
          ) : cmdsType === 'FA_18C' ? (
            <>
              <EfbInfoTile
                label="AN/ALE-47 Controller"
                value="OPERATIONAL"
                valueClass="text-emerald-300"
              />
              <EfbInfoTile
                label="Inter-Program Delay"
                value={`${delaySec != null ? delaySec : 0} sec`}
                valueClass="text-purple-300"
                mono
              />
              <EfbInfoTile
                label="DTC Profile Target"
                value="ALR67/ALE47"
                valueClass="text-sky-300"
                mono
              />
            </>
          ) : (
            <>
              <EfbInfoTile
                label="Auto Threat Responses"
                value={`${autoPrograms.length || 5} Active`}
                valueClass="text-emerald-300"
              />
              <EfbInfoTile
                label="AN/ALE-47"
                value="F-14B(U) Cartridge"
                valueClass="text-sky-300"
              />
              <EfbInfoTile
                label="Program Allocation"
                value="8 Discrete Plans"
                valueClass="text-purple-300"
              />
            </>
          )}
        </div>
      </section>

      {cmdsType === 'F_14BU' && autoPrograms.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-purple-300">
              Automatic Threat Response &amp; Priority Overrides
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-4 py-3">Threat Classification</th>
                  <th className="px-3 py-3 text-center">Assigned Program</th>
                  <th className="px-3 py-3 text-center">Dispense Threshold</th>
                  <th className="px-4 py-3">Tactical Response Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {autoPrograms.map(([tName, tData]) => {
                  const pNum = tData?.program ?? 1;
                  const thresh = Number(tData?.threshold ?? 1);
                  const threshLabel =
                    thresh === 3
                      ? 'LAUNCH (Critical)'
                      : thresh === 2
                        ? 'TRACK (Medium)'
                        : thresh === 1
                          ? 'SEARCH (Low)'
                          : `Threshold ${thresh}`;
                  const threshClass =
                    thresh === 3
                      ? 'text-rose-300'
                      : thresh === 2
                        ? 'text-amber-300'
                        : 'text-sky-300';
                  return (
                    <tr key={tName} className="hover:bg-stone-800/40">
                      <td className="px-4 py-3 font-semibold text-stone-100">{tName} Threat</td>
                      <td className="px-3 py-3 text-center">
                        <span className="px-2 py-0.5 rounded-md border border-purple-500/40 bg-purple-500/20 font-mono text-xs font-bold text-purple-200">
                          PROG {pNum}
                        </span>
                      </td>
                      <td className={`px-3 py-3 text-center font-mono font-bold ${threshClass}`}>
                        {threshLabel}
                      </td>
                      <td className="px-4 py-3 text-stone-400">
                        Auto triggers CMDS Program {pNum} when {tName} radars transition to{' '}
                        {threshLabel}.
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-purple-300">
            {programsHeading}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-3 py-3 text-center">Program</th>
                <th className="px-4 py-3">Label / Description</th>
                {cmdsType === 'FA_18C' ? (
                  <>
                    <th className="px-4 py-3">Chaff Dispense Parameters</th>
                    <th className="px-3 py-3 text-center">Flare Qty</th>
                    <th className="px-3 py-3 text-center">Total Expenditure</th>
                  </>
                ) : (
                  <>
                    {cmdsType === 'F_14BU' && <th className="px-3 py-3 text-center">Priority</th>}
                    <th className="px-4 py-3">Chaff (BQ &times; BI · SQ &times; SI)</th>
                    <th className="px-4 py-3">Flare (BQ &times; BI · SQ &times; SI)</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {programs.length > 0 ? (
                programs.map(([pKey, pCfg]) => {
                  const isBypass =
                    pKey.toUpperCase() === 'BYP' || pKey.toUpperCase() === 'BYPASS';
                  const chaff = pCfg.chaff || {};
                  const flare = pCfg.flare || {};
                  const cQty = Number(chaff.quantity ?? 1);
                  const cInt = Number(chaff.interval ?? 1);
                  const cRep = Number(chaff.repeat ?? 1);
                  const fQty = Number(flare.quantity ?? 0);
                  const cBQ = Number(chaff.burst_qty ?? 1);
                  const cBI = Number(chaff.burst_interval ?? 0.02);
                  const cSQ = Number(chaff.salvo_qty ?? 1);
                  const cSI = Number(chaff.salvo_interval ?? 1);
                  const totalChaff = cBQ * cSQ;
                  const fBQ = Number(flare.burst_qty ?? 1);
                  const fBI = Number(flare.burst_interval ?? 0.02);
                  const fSQ = Number(flare.salvo_qty ?? 1);
                  const fSI = Number(flare.salvo_interval ?? 1);
                  const totalFlare = fBQ * fSQ;
                  const pri = Number(pCfg.priority ?? 0);
                  const priLabel = pri === 1 ? 'CHAFF' : pri === 2 ? 'FLARE' : 'NORM';
                  const priClass =
                    pri === 1
                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                      : pri === 2
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-stone-800 text-stone-400 border-stone-700';

                  return (
                    <tr
                      key={pKey}
                      className={isBypass ? 'bg-rose-500/10' : 'hover:bg-stone-800/40'}
                    >
                      <td
                        className={`px-3 py-3 text-center font-mono font-bold ${
                          isBypass ? 'text-rose-300' : 'text-purple-300'
                        }`}
                      >
                        {pKey.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3 font-semibold text-stone-100">
                        {pCfg.label || pKey}
                      </td>
                      {cmdsType === 'FA_18C' ? (
                        <>
                          <td className="px-4 py-3 font-mono text-sky-300">
                            <strong>{cQty}</strong> qty &middot; <strong>{cInt}s</strong> int
                            &middot; <strong>{cRep}x</strong> rep
                          </td>
                          <td
                            className={`px-3 py-3 text-center font-mono font-bold ${
                              fQty > 0 ? 'text-amber-300' : 'text-stone-500'
                            }`}
                          >
                            {fQty > 0 ? `${fQty} / cycle` : 'None'}
                          </td>
                          <td className="px-3 py-3 text-center font-mono font-bold whitespace-nowrap">
                            <span className="text-sky-300">{cQty * cRep} Chaff</span>
                            <span className="text-stone-500"> + </span>
                            <span className="text-amber-300">{fQty} Flare</span>
                          </td>
                        </>
                      ) : (
                        <>
                          {cmdsType === 'F_14BU' && (
                            <td className="px-3 py-3 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-md border font-mono text-xs font-bold ${priClass}`}
                              >
                                {priLabel}
                              </span>
                            </td>
                          )}
                          <td
                            className={`px-4 py-3 font-mono text-xs sm:text-sm ${
                              totalChaff > 0 ? 'text-sky-300' : 'text-stone-500'
                            }`}
                          >
                            {totalChaff > 0
                              ? `${cBQ} BQ @ ${cBI}s · ${cSQ} SQ @ ${cSI}s (${totalChaff} total)`
                              : 'None'}
                          </td>
                          <td
                            className={`px-4 py-3 font-mono text-xs sm:text-sm ${
                              totalFlare > 0 ? 'text-amber-300' : 'text-stone-500'
                            }`}
                          >
                            {totalFlare > 0
                              ? `${fBQ} BQ @ ${fBI}s · ${fSQ} SQ @ ${fSI}s (${totalFlare} total)`
                              : 'None'}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={cmdsType === 'F_14BU' ? 5 : 4}
                    className="px-4 py-8 text-center text-stone-500 italic"
                  >
                    No CMDS programs configured.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <EfbCalloutCard
        title="Electronic Warfare & Countermeasure Guidance"
        accentClass="text-purple-300"
        borderClass="border-l-purple-500"
      >
        <p>
          &bull; <strong>Radar SAM Evasion:</strong> Execute 3-9 line beaming maneuvers with
          sustained chaff dispensing (e.g. MAN 1 / MAN 5 / PROG 5) to break Doppler radar gate locks.
        </p>
        <p>
          &bull; <strong>IR / MANPADS Threats:</strong> Deploy pre-emptive flare bursts prior to
          rolling into terminal attack dive. Throttle back out of afterburner when evading
          heat-seeking missiles.
        </p>
        <p>
          &bull; <strong>Bingo Alert:</strong> Maintain minimum reserve to cover transit and
          recovery through hostile air defense umbrellas.
        </p>
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 6. COMM 1 / COMM 2 PAGE
 * ========================================================================== */
export const EfbCommPage: React.FC<{
  data: KneeboardDataPayload;
  radioKey: 'comm1' | 'comm2';
  radio: KneeboardCommRadio;
}> = ({ data, radioKey, radio }) => {
  const { copiedKey, copy } = useCopyState();
  const label = radioKey === 'comm1' ? 'COMM 1' : 'COMM 2';
  const accentText = radioKey === 'comm1' ? 'text-sky-300' : 'text-emerald-300';
  const channels = Array.isArray(radio?.channels) ? radio.channels : [];
  const mids = data.mids_settings;
  const showMids =
    radioKey === 'comm2' &&
    data.has_mids &&
    mids &&
    (mids.mids_a_channel || mids.mids_b_channel || mids.mids_a_name || mids.mids_b_name);

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={showMids ? 'COMM 2 / MIDS' : label}
        badgeClass={
          radioKey === 'comm1'
            ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
        }
        title={`${label} Radio Presets · ${data.callsign}`}
        subtitle={
          <>
            <span>
              Radio: <strong className="text-stone-200">{radio?.title || label}</strong>
            </span>
            <span>
              &middot; Bands:{' '}
              <strong className="text-stone-200">{radio?.bands || 'UHF/VHF'}</strong>
            </span>
          </>
        }
        icon={
          <Radio
            className={`w-6 h-6 ${radioKey === 'comm1' ? 'text-sky-400' : 'text-emerald-400'}`}
            weight="duotone"
          />
        }
        data={data}
        rightMetaLabel="Presets"
        rightMetaValue={String(channels.length)}
      />

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800 flex items-center justify-between gap-2">
          <h2 className={`font-mono text-xs font-bold uppercase tracking-wider ${accentText}`}>
            {label} Tactical Frequency Channel Presets
          </h2>
          <span className="text-xs text-stone-400">Click any frequency to copy</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-3 py-3 text-center w-16">CH #</th>
                <th className="px-4 py-3">Agency / Net / Station</th>
                <th className="px-3 py-3 whitespace-nowrap">Frequency</th>
                <th className="px-3 py-3 text-center w-20">Mod</th>
                <th className="px-3 py-3 text-center w-20">Band</th>
                <th className="px-4 py-3">Remarks &amp; Usage Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {channels.length > 0 ? (
                channels.map((ch, idx) => {
                  const mod = String(ch.modulation || 'AM').toUpperCase();
                  const band = String(
                    ch.band || (radioKey === 'comm1' ? 'UHF' : 'VHF')
                  ).toUpperCase();
                  const freqStr = String(ch.frequency || '');
                  const isMidsFreq =
                    mod === 'MIDS' || band === 'MIDS' || freqStr.toUpperCase().includes('MIDS');
                  const isNumericFreq =
                    Boolean(freqStr) && !isMidsFreq && /^\d+(\.\d+)?$/.test(freqStr.trim());
                  const modClass =
                    mod === 'MIDS'
                      ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                      : mod === 'FM'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-sky-500/20 text-sky-300 border-sky-500/40';
                  const bandClass =
                    band === 'MIDS'
                      ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                      : band === 'VHF'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-stone-800 text-stone-200 border-stone-700';

                  return (
                    <tr key={idx} className="hover:bg-stone-800/40">
                      <td className={`px-3 py-3 text-center font-mono font-bold text-base ${accentText}`}>
                        {ch.channel ?? idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-stone-100">
                        {ch.name || '---'}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {freqStr ? (
                          <EfbCopyChip
                            value={`${freqStr}${isNumericFreq ? ' MHz' : ''}`}
                            label="frequency"
                            isCopied={copiedKey === `${radioKey}-${idx}`}
                            onCopy={() => copy(`${radioKey}-${idx}`, freqStr)}
                            className={`font-bold text-base ${accentText}`}
                          />
                        ) : (
                          <span className="text-stone-500 font-mono">---</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border font-mono text-xs font-bold ${modClass}`}
                        >
                          {mod}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border font-mono text-xs font-bold ${bandClass}`}
                        >
                          {band}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-stone-400">
                        {ch.notes || ch.source || '—'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-stone-500 italic">
                    No preset channels configured for {label}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {showMids && mids ? (
        <section className="rounded-2xl border border-purple-500/35 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800 flex items-center gap-2">
            <Broadcast className="w-5 h-5 text-purple-400" weight="duotone" />
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-purple-300">
              Link 16 / MIDS Tactical Datalink &amp; Vocal Net Assignments
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-4 py-3">Net Assignment</th>
                  <th className="px-3 py-3 text-center">MIDS Channel</th>
                  <th className="px-4 py-3">Preset / Squadron Net</th>
                  <th className="px-4 py-3">Purpose &amp; Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {(mids.mids_a_channel || mids.mids_a_name) && (
                  <tr className="hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-bold text-sky-300">MIDS A (Voice 1 / Net A)</td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2.5 py-0.5 rounded-md border border-sky-500/40 bg-sky-500/20 font-mono text-xs font-bold text-sky-200">
                        CH {mids.mids_a_channel || '44'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-100">
                      {mids.mids_a_name || 'MIDS A'}
                    </td>
                    <td className="px-4 py-3 text-stone-400">
                      {mids.mids_a_notes || 'Interflight Tactical Datalink'}
                    </td>
                  </tr>
                )}
                {(mids.mids_b_channel || mids.mids_b_name) && (
                  <tr className="hover:bg-stone-800/40">
                    <td className="px-4 py-3 font-bold text-emerald-300">
                      MIDS B (Voice 2 / Net B)
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2.5 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/20 font-mono text-xs font-bold text-emerald-200">
                        CH {mids.mids_b_channel || '49'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-stone-100">
                      {mids.mids_b_name || 'MIDS B'}
                    </td>
                    <td className="px-4 py-3 text-stone-400">
                      {mids.mids_b_notes || 'Package / Tactical Net'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <EfbCalloutCard
        title={
          radioKey === 'comm1'
            ? 'Standard Emergency & Guard Frequencies'
            : 'Radio Management Guidance'
        }
        accentClass={accentText}
        borderClass={radioKey === 'comm1' ? 'border-l-sky-500' : 'border-l-emerald-500'}
      >
        {radioKey === 'comm1' ? (
          <>
            <p>
              &bull; <strong>UHF Guard:</strong>{' '}
              <span className="font-mono text-amber-300">243.000 MHz (AM)</span> &nbsp;&bull;&nbsp;{' '}
              <strong>VHF Guard / Distress:</strong>{' '}
              <span className="font-mono text-amber-300">121.500 MHz (AM)</span>
            </p>
            <p>
              &bull; Maintain radio discipline. Check in on designated Agency frequencies with
              Callsign, Flight Size, and Mission Tasking.
            </p>
          </>
        ) : (
          <p>
            &bull; Designate COMM 1 for primary Flight Lead / Agency traffic and COMM 2 for
            Intra-flight, Auxiliary, or Package Tactical Coordination.
          </p>
        )}
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 7. RECOVERY PAGE
 * ========================================================================== */
export const EfbRecoveryPage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const { copiedKey, copy } = useCopyState();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const rec = data.recovery_pattern;
  if (!rec) return null;

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`${data.flight_rules || 'VFR'} Recovery`}
        badgeClass="bg-indigo-500/20 text-indigo-300 border-indigo-500/40"
        title={`Recovery Procedure & Overhead Pattern · ${data.callsign}`}
        subtitle={
          <>
            <span>Airfield Recovery, Overhead Break &amp; Landing Profile</span>
            {data.theatre_name && <span>&middot; {data.theatre_name}</span>}
          </>
        }
        icon={<AirplaneLanding className="w-6 h-6 text-indigo-400" weight="duotone" />}
        data={data}
        rightMetaLabel="Runway"
        rightMetaValue={`RWY ${rec.runway}`}
      />

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-indigo-300">
          Airfield Recovery Specifications &amp; Pattern Profile
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <EfbInfoTile
            label="Recovery Airfield"
            value={rec.airbase_name}
            valueClass="text-indigo-300"
            sub={rec.icao || undefined}
          />
          <EfbInfoTile
            label="Active Runway & Inbound"
            value={`RWY ${rec.runway}`}
            valueClass="text-sky-300"
            mono
            sub={fmtHeading3(rec.course)}
          />
          <EfbInfoTile
            label="Break Direction & Downwind"
            value={`${String(rec.turn_direction || 'LEFT').toUpperCase()} BREAK`}
            valueClass="text-purple-300"
            sub={fmtHeading3(rec.downwind_heading)}
          />
          <EfbInfoTile
            label="Field Elevation"
            value={`${fmtNum(rec.elevation)} ft MSL`}
            mono
          />
          <EfbInfoTile
            label="Pattern Altitude"
            value={`${fmtNum(rec.pattern_alt)} ft MSL`}
            valueClass="text-teal-300"
            mono
            sub={`${fmtNum(rec.pattern_alt - rec.elevation)}' AGL`}
          />
          <EfbInfoTile
            label="Break Altitude & Speed"
            value={`${fmtNum(rec.break_alt)} ft MSL`}
            valueClass="text-amber-300"
            mono
            sub={`${rec.break_speed} kts`}
          />
          <EfbInfoTile
            label="Tower / Local ATC"
            value={
              rec.tower_freq ? (
                <EfbCopyChip
                  value={rec.tower_freq}
                  isCopied={copiedKey === 'rec-tower'}
                  onCopy={() => copy('rec-tower', rec.tower_freq!)}
                  className="text-emerald-300 font-bold"
                />
              ) : (
                'Tower Direct'
              )
            }
            valueClass="text-emerald-300"
          />
          <EfbInfoTile
            label="TACAN / ILS"
            value={`${rec.tacan ? `TCN ${rec.tacan}` : 'TACAN N/A'}`}
            sub={rec.ils ? `ILS ${rec.ils}` : undefined}
            mono
          />
        </div>
      </section>

      {rec.diagram_base64 ? (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3 shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-indigo-300">
              Tactical Airfield Overhead Pattern Diagram
            </h2>
            <span className="text-xs text-stone-400">Click diagram to enlarge</span>
          </div>
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="w-full rounded-xl overflow-hidden bg-white border border-stone-700 p-2 cursor-pointer hover:ring-2 hover:ring-amber-500/60 transition"
          >
            <img
              src={rec.diagram_base64}
              alt="Overhead Pattern Diagram"
              className="w-full max-h-[420px] object-contain mx-auto block"
            />
          </button>
          {lightboxOpen && (
            <EfbImageLightbox
              src={rec.diagram_base64}
              title={`${rec.airbase_name} — Overhead Pattern Diagram`}
              onClose={() => setLightboxOpen(false)}
            />
          )}
        </section>
      ) : null}

      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-indigo-300">
            Overhead Break Maneuvering &amp; Pilot Action Profile
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">Stage</th>
                <th className="px-3 py-3">Track / Hdg</th>
                <th className="px-3 py-3 text-center">Target Alt</th>
                <th className="px-3 py-3 text-center">Airspeed</th>
                <th className="px-3 py-3">Aircraft Config</th>
                <th className="px-4 py-3">Pilot Action &amp; Comms</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {(rec.stages || []).map((stg, idx) => (
                <tr key={idx} className="hover:bg-stone-800/40">
                  <td className="px-4 py-3">
                    <span className="inline-block px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 font-mono text-xs font-bold text-stone-100 whitespace-nowrap">
                      {stg.name}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-stone-200 whitespace-nowrap">
                    {stg.track}
                  </td>
                  <td className="px-3 py-3 text-center font-mono font-bold text-sky-300 whitespace-nowrap">
                    {stg.alt}
                  </td>
                  <td className="px-3 py-3 text-center font-mono font-bold text-amber-300 whitespace-nowrap">
                    {stg.speed}
                  </td>
                  <td className="px-3 py-3 font-semibold text-indigo-300">{stg.config}</td>
                  <td className="px-4 py-3 text-stone-300 leading-snug">{stg.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <EfbCalloutCard
        title="Waveoff, Go-Around & Emergency Recovery"
        accentClass="text-rose-300"
        borderClass="border-l-rose-500"
      >
        <p>
          &bull; <strong>Waveoff / Fouled Deck:</strong> Advance throttles to MIL/MAX power
          immediately, level wings, pitch 8-10° nose-up. Clean configuration on positive rate.
          Climb to pattern altitude ({fmtNum(rec.pattern_alt)}&apos; MSL), offset to the dead side
          / runway heading, report &ldquo;Waveoff / Going around&rdquo;, and re-enter downwind.
        </p>
        <p>
          &bull; <strong>Divert / Bingo State:</strong> If fuel reaches Bingo state or airfield
          goes below recovery minimums, execute immediate climb on runway heading to divert
          altitude and proceed to divert airfield.
        </p>
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 8. SUPPORT PAGE
 * ========================================================================== */
export const EfbSupportPage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const { copiedKey, copy } = useCopyState();
  const assets = data.support_assets || [];
  const airSupport = assets.filter((a) => String(a.type || '').toLowerCase() !== 'sam');
  const airDefense = assets.filter((a) => String(a.type || '').toLowerCase() === 'sam');

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`${assets.length} Assets`}
        badgeClass="bg-purple-500/20 text-purple-300 border-purple-500/40"
        title={`Support Assets & Air Defense · ${data.callsign}`}
        subtitle={
          <>
            <span>Tankers, AWACS / C2 &amp; Friendly Air Defense Batteries</span>
            {data.theatre_name && <span>&middot; {data.theatre_name}</span>}
          </>
        }
        icon={<ShieldWarning className="w-6 h-6 text-purple-400" weight="duotone" />}
        data={data}
      />

      {(airSupport.length > 0 || airDefense.length === 0) && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-sky-300">
              Operational Support Assets (Tanker / AWACS)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-4 py-3">Asset / Callsign</th>
                  <th className="px-3 py-3 text-center">Type</th>
                  <th className="px-3 py-3">Frequency</th>
                  <th className="px-3 py-3 text-center">TACAN</th>
                  <th className="px-3 py-3">Alt / Speed</th>
                  <th className="px-4 py-3">Orbit &amp; Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {airSupport.length > 0 ? (
                  airSupport.map((asset, idx) => {
                    const t = String(asset.type || '').toLowerCase();
                    const badgeLabel =
                      t === 'tanker'
                        ? 'TANKER'
                        : t === 'awacs'
                          ? 'AWACS'
                          : String(asset.type_label || 'ASSET').toUpperCase();
                    const badgeClass =
                      t === 'tanker'
                        ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                        : t === 'awacs'
                          ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                          : 'bg-stone-800 text-stone-300 border-stone-700';
                    const freqRaw = asset.frequency || '';
                    const freqLabel = freqRaw
                      ? freqRaw.includes('MHz')
                        ? freqRaw
                        : `${freqRaw} MHz`
                      : '';
                    return (
                      <tr key={idx} className="hover:bg-stone-800/40">
                        <td className="px-4 py-3">
                          <div className="font-bold text-stone-100">{asset.title}</div>
                          {asset.aircraft_type && asset.aircraft_type !== asset.title && (
                            <div className="text-xs text-stone-400">{asset.aircraft_type}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md border font-mono text-xs font-bold ${badgeClass}`}
                          >
                            {badgeLabel}
                          </span>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {freqRaw ? (
                            <EfbCopyChip
                              value={freqLabel}
                              isCopied={copiedKey === `sup-freq-${idx}`}
                              onCopy={() => copy(`sup-freq-${idx}`, freqRaw)}
                              className="text-sky-300 font-bold"
                            />
                          ) : (
                            <span className="text-stone-500">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-center">
                          {asset.tacan ? (
                            <span className="px-2 py-0.5 rounded-md border border-emerald-500/40 bg-emerald-500/20 font-mono text-xs font-bold text-emerald-300">
                              {asset.tacan}
                            </span>
                          ) : (
                            <span className="text-stone-500">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-stone-200 whitespace-nowrap">
                          {asset.altitude || asset.speed ? (
                            <>
                              {asset.altitude || ''}
                              {asset.altitude && asset.speed ? ' @ ' : ''}
                              {asset.speed || ''}
                            </>
                          ) : (
                            <span className="text-stone-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-stone-300">
                          {asset.orbit && <div className="font-semibold">{asset.orbit}</div>}
                          {asset.description && (
                            <div className="text-xs text-stone-400 italic">
                              {asset.description}
                            </div>
                          )}
                          {!asset.orbit && !asset.description && (
                            <span className="text-stone-500">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-stone-500 italic">
                      No operational support assets currently registered in this theatre.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {airDefense.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-rose-300">
              Friendly Air Defense / SAM Sites ({airDefense.length})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-4 py-3">Site / Callsign</th>
                  <th className="px-3 py-3 text-center">Type</th>
                  <th className="px-3 py-3">MGRS Grid</th>
                  <th className="px-3 py-3 text-center">Range</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {airDefense.map((asset, idx) => (
                  <tr key={idx} className="hover:bg-stone-800/40">
                    <td className="px-4 py-3">
                      <div className="font-bold text-stone-100">{asset.title}</div>
                      {asset.sam_name && asset.sam_name !== asset.title && (
                        <div className="text-xs text-stone-400">{asset.sam_name}</div>
                      )}
                      {asset.sam_rwr && (
                        <div className="text-xs font-mono text-rose-300">RWR: {asset.sam_rwr}</div>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center">
                      <span className="px-2 py-0.5 rounded-md border border-rose-500/40 bg-rose-500/20 font-mono text-xs font-bold text-rose-300">
                        AIR DEF
                      </span>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {asset.mgrs ? (
                        <EfbCopyChip
                          value={asset.mgrs}
                          isCopied={copiedKey === `sam-mgrs-${idx}`}
                          onCopy={() => copy(`sam-mgrs-${idx}`, asset.mgrs!)}
                          className="text-amber-200 font-bold"
                        />
                      ) : (
                        <span className="text-stone-500">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-center font-mono">
                      {asset.sam_range ? (
                        <>
                          <div className="font-bold text-stone-100">{asset.sam_range}</div>
                          {asset.sam_alt_envelope && (
                            <div className="text-xs text-stone-400">{asset.sam_alt_envelope}</div>
                          )}
                        </>
                      ) : (
                        <span className="text-stone-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {asset.frequency && (
                        <div className="font-mono font-bold text-sky-300">
                          {asset.frequency.includes('MHz')
                            ? asset.frequency
                            : `${asset.frequency} MHz`}
                        </div>
                      )}
                      {asset.description && (
                        <div className="text-xs text-stone-400 italic">{asset.description}</div>
                      )}
                      {!asset.frequency && !asset.description && (
                        <span className="text-stone-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <EfbCalloutCard
        title="Support Net Operating Protocols"
        accentClass="text-purple-300"
        borderClass="border-l-purple-500"
      >
        <p>
          &bull; <strong>Air Refueling:</strong> Contact tanker on designated frequency prior to
          anchor entry. Squawk assigned mode and verify boom/probe compatibility.
        </p>
        <p>
          &bull; <strong>Air Defense / SAM Umbrella:</strong> Maintain strict adherence to Safe
          Transit Corridors and IFF Mode 4 interrogation response.
        </p>
      </EfbCalloutCard>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 9. WEATHER PAGE
 * ========================================================================== */
export const EfbWeatherPage: React.FC<{ data: KneeboardDataPayload }> = ({ data }) => {
  const { copiedKey, copy } = useCopyState();
  const wx = data.detailed_weather || {};
  const wxCat = String(wx.flight_category || data.flight_rules || 'VFR').toUpperCase();
  const wxSource =
    wx.data_source || (data.server_name ? `Server: ${data.server_name}` : 'Mission Briefing');
  const metarSourceLabel =
    wx.metar_source === 'live_metar'
      ? 'Live Server / RealWeather METAR'
      : wx.metar_source === 'synthesized'
        ? 'Derived from Live DCS Telemetry'
        : wx.metar_source === 'mission_briefing'
          ? 'Mission Briefing Weather'
          : null;

  const atisRows: KneeboardAtisRow[] = [];
  if (wx.departure_atis) atisRows.push({ ...wx.departure_atis, role: 'DEPARTURE' });
  if (wx.destination_atis) atisRows.push({ ...wx.destination_atis, role: 'DESTINATION' });

  const cloudLayers = Array.isArray(wx.cloud_layers) ? wx.cloud_layers : [];
  const rawMetar = wx.raw_metar || data.weather || 'METAR NOT REPORTED';

  return (
    <EfbPageShell>
      <EfbPageHeaderCard
        badge={`CAT: ${wxCat}`}
        badgeClass={wxCatBadgeClass(wxCat)}
        title={`Atmospheric & Weather Report · ${data.callsign}`}
        subtitle={
          <>
            <span>
              Source: <strong className="text-stone-200">{wxSource}</strong>
            </span>
            {data.theatre_name && <span>&middot; {data.theatre_name}</span>}
            {wx.weather_name && (
              <span>
                &middot; Conditions: <strong className="text-stone-200">{wx.weather_name}</strong>
              </span>
            )}
          </>
        }
        icon={<CloudSun className="w-6 h-6 text-amber-400" weight="duotone" />}
        data={data}
      />

      {/* METAR */}
      <section className="rounded-2xl border border-stone-800 border-l-4 border-l-amber-500 bg-stone-900/90 p-5 space-y-2.5 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-mono text-xs font-bold uppercase tracking-wider text-amber-300">
            METAR: Official Meteorological Observation
          </div>
          <div className="flex items-center gap-2">
            {metarSourceLabel && (
              <span className="text-xs font-mono text-stone-400">{metarSourceLabel}</span>
            )}
            <EfbCopyChip
              value={copiedKey === 'metar' ? 'Copied' : 'Copy METAR'}
              isCopied={copiedKey === 'metar'}
              onCopy={() => copy('metar', rawMetar)}
              className="text-stone-300 text-xs"
            />
          </div>
        </div>
        <div className="rounded-xl bg-stone-950 border border-stone-800 p-4 font-mono text-sm sm:text-base text-stone-100 break-words leading-relaxed">
          {rawMetar}
        </div>
      </section>

      {/* Live ATIS */}
      {atisRows.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
          <div className="px-5 py-3.5 border-b border-stone-800">
            <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-sky-300">
              Live Airfield ATIS &amp; Active Runways
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
                <tr>
                  <th className="px-4 py-3">Airfield</th>
                  <th className="px-3 py-3 text-center">Active RWY</th>
                  <th className="px-3 py-3">Surface Wind</th>
                  <th className="px-3 py-3">QNH (Altimeter)</th>
                  <th className="px-3 py-3">QFE (Field)</th>
                  <th className="px-3 py-3 text-center">Temp / Vis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-sm">
                {atisRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-stone-800/40">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${
                            row.role === 'DEPARTURE'
                              ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                              : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                          }`}
                        >
                          {row.role}
                        </span>
                        <span className="font-bold text-stone-100">{row.label}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center font-mono font-bold text-stone-100">
                      {row.active_runways?.length ? row.active_runways.join(', ') : 'N/R'}
                    </td>
                    <td className="px-3 py-3 font-mono font-bold text-sky-300">
                      {row.wind_text || 'N/A'}
                    </td>
                    <td className="px-3 py-3 font-mono text-amber-200">
                      {row.qnh_inhg ? (
                        <>
                          <div className="font-bold">{row.qnh_inhg}</div>
                          <div className="text-xs text-stone-400">{row.qnh_hpa || ''}</div>
                        </>
                      ) : (
                        'N/A'
                      )}
                    </td>
                    <td className="px-3 py-3 font-mono text-stone-200">
                      {row.qfe_inhg ? (
                        <>
                          <div className="font-bold">{row.qfe_inhg}</div>
                          <div className="text-xs text-stone-400">{row.qfe_hpa || ''}</div>
                        </>
                      ) : (
                        'N/A'
                      )}
                    </td>
                    <td className="px-3 py-3 text-center font-mono text-stone-200">
                      <div>{row.temp_c || 'N/A'}</div>
                      <div className="text-xs text-stone-400">{row.vis_km || ''}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Surface Observations */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3.5 shadow-lg">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
          Surface Observations &amp; Atmospheric Pressures
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <EfbInfoTile
            label="Surface Wind"
            value={wx.surface_wind || 'N/A'}
            valueClass="text-sky-300"
            mono
          />
          <EfbInfoTile
            label={wx.dew_c ? 'Temp / Dew Point' : 'Temperature'}
            value={
              <>
                {wx.temp_c || 'N/A'}
                {wx.dew_c
                  ? ` / ${wx.dew_c}`
                  : wx.temp_f && wx.temp_f !== 'N/A'
                    ? ` (${wx.temp_f})`
                    : ''}
              </>
            }
            mono
          />
          <EfbInfoTile
            label="Altimeter (QNH)"
            value={wx.qnh_inhg || 'N/A'}
            sub={wx.qnh_hpa && wx.qnh_hpa !== 'N/A' ? wx.qnh_hpa : undefined}
            valueClass="text-amber-300"
            mono
          />
          <EfbInfoTile
            label="Surface Visibility"
            value={wx.vis_km || 'N/A'}
            sub={
              wx.vis_sm && wx.vis_sm !== 'N/A'
                ? `${wx.vis_sm}${wx.vis_nm ? ` / ${wx.vis_nm}` : ''}`
                : undefined
            }
            mono
          />
          <EfbInfoTile
            label="Lowest Ceiling"
            value={wx.lowest_ceiling || 'Unlimited'}
          />
        </div>
      </section>

      {/* Winds Aloft */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-sky-300">
            Winds Aloft &amp; Thermal Layers Profile
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">Altitude Level</th>
                <th className="px-4 py-3">Wind Vector</th>
                <th className="px-4 py-3">Application</th>
                <th className="px-4 py-3">Operational Considerations</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-sky-300">Surface (Ground / MSL)</td>
                <td className="px-4 py-3 font-mono font-bold text-stone-100">
                  {wx.surface_wind || 'N/A'}
                </td>
                <td className="px-4 py-3 text-stone-200">Active Runway Crosswind Check</td>
                <td className="px-4 py-3 text-stone-400">
                  Takeoff &amp; Landing Roll Performance
                </td>
              </tr>
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-sky-300">
                  Low Altitude (2,000m / 6,600 ft)
                </td>
                <td className="px-4 py-3 font-mono font-bold text-stone-100">
                  {wx.wind_2000 || 'Not Reported'}
                </td>
                <td className="px-4 py-3 text-stone-200">Ingress / Holding Speeds</td>
                <td className="px-4 py-3 text-stone-400">
                  Terrain clearance &amp; CAS holding altitudes
                </td>
              </tr>
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-sky-300">
                  High Altitude (8,000m / 26,000 ft)
                </td>
                <td className="px-4 py-3 font-mono font-bold text-stone-100">
                  {wx.wind_8000 || 'Not Reported'}
                </td>
                <td className="px-4 py-3 text-stone-200">Jet Stream / Transit Speeds</td>
                <td className="px-4 py-3 text-stone-400">
                  Fuel Burn, Tanker Tracks &amp; Weapon Delivery
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Cloud Decks */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Cloud Decks &amp; Ceiling Analysis
          </h2>
          {wx.cloud_preset && (
            <span className="text-xs font-mono text-stone-400">Preset: {wx.cloud_preset}</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">Layer / Code</th>
                <th className="px-4 py-3">Coverage &amp; Cloud Type</th>
                <th className="px-3 py-3 text-center">Base Altitude</th>
                <th className="px-3 py-3 text-center">Tops / Thickness</th>
                <th className="px-3 py-3 text-center">Icing / Hazard</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              {cloudLayers.length > 0 ? (
                cloudLayers.map((layer, idx) => {
                  const isCb = layer.name.includes('Cumulonimbus');
                  const isHeavy = layer.code === 'OVC' || layer.code === 'BKN';
                  const hazardClass = isCb
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : isHeavy
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                  return (
                    <tr key={idx} className="hover:bg-stone-800/40">
                      <td className="px-4 py-3">
                        <span className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 font-mono text-xs font-bold text-stone-100">
                          {layer.code}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-semibold text-stone-100">{layer.name}</td>
                      <td className="px-3 py-3 text-center font-mono font-bold text-stone-200">
                        {layer.base_ft ? `${fmtNum(layer.base_ft)} ft MSL` : 'Surface'}
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-stone-300">
                        {layer.tops_ft
                          ? `${fmtNum(layer.tops_ft)} ft (${fmtNum(layer.thickness_ft)} ft thick)`
                          : '---'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md border font-mono text-xs font-bold ${hazardClass}`}
                        >
                          {isCb ? 'SEVERE CONV' : isHeavy ? 'MODERATE' : 'LIGHT / NONE'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-stone-400 italic">
                    Clear Skies (SKC / CAVOK) &middot; No active cloud decks or restrictions
                    reported.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hazards */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-lg">
        <div className="px-5 py-3.5 border-b border-stone-800">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400">
            Environmental Hazards, Precipitation &amp; Visibility Factors
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-stone-950/80 text-[11px] font-mono uppercase tracking-wider text-stone-400 border-b border-stone-800">
              <tr>
                <th className="px-4 py-3">Factor</th>
                <th className="px-4 py-3">Observed Condition</th>
                <th className="px-4 py-3">Tactical Implication</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-sm">
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-stone-100">Precipitation</td>
                <td
                  className={`px-4 py-3 ${
                    wx.precipitation && wx.precipitation !== 'None'
                      ? 'text-rose-300 font-bold'
                      : 'text-stone-300'
                  }`}
                >
                  {wx.precipitation || 'None'}
                </td>
                <td className="px-4 py-3 text-stone-400">
                  Sensor degradation (FLIR / Laser spot track) in moisture
                </td>
              </tr>
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-stone-100">
                  Fog &amp; Visibility Restrictions
                </td>
                <td className="px-4 py-3 text-stone-300">
                  {wx.fog_enabled
                    ? `Fog Active (Vis: ${wx.fog_vis || 'N/A'}, Thick: ${wx.fog_thick || 'N/A'})`
                    : 'None Reported'}
                </td>
                <td className="px-4 py-3 text-stone-400">
                  Approach minimums &amp; instrument recovery requirements
                </td>
              </tr>
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-stone-100">
                  Dust &amp; Airborne Particulates
                </td>
                <td className="px-4 py-3 text-stone-300">
                  {wx.dust_density || 'None / Clear Air'}
                </td>
                <td className="px-4 py-3 text-stone-400">
                  Visual target identification range at long standoff
                </td>
              </tr>
              <tr className="hover:bg-stone-800/40">
                <td className="px-4 py-3 font-semibold text-stone-100">
                  Turbulence &amp; Thermal Activity
                </td>
                <td className="px-4 py-3 text-stone-300">{wx.turbulence || 'Smooth / None'}</td>
                <td className="px-4 py-3 text-stone-400">
                  Low-altitude bombing accuracy &amp; aerial refueling stability
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </EfbPageShell>
  );
};

/* ============================================================================
 * 10. AIRFIELD CHART PAGE
 * ========================================================================== */
/**
 * Shared zoomable image viewer used by airfield chart and image-type standard pages:
 * compact header bar (caller-supplied identity block) + Fit Height/Fill Width, zoom and lightbox.
 */
const EfbImagePageViewer: React.FC<{
  headerContent: React.ReactNode;
  src: string;
  alt: string;
  lightboxTitle: string;
  unavailableLabel: string;
  footer?: React.ReactNode;
}> = ({ headerContent, src, alt, lightboxTitle, unavailableLabel, footer }) => {
  const [fitMode, setFitMode] = useState<'fit_height' | 'fill_width'>('fit_height');
  const [zoomPercent, setZoomPercent] = useState(100);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  return (
    <div className="flex-1 flex flex-col min-h-0 h-full w-full px-3 sm:px-5 py-3 gap-3">
      {/* Compact Header Bar */}
      <div className="shrink-0 rounded-2xl border border-stone-800 bg-stone-900/95 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        {headerContent}

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setFitMode((m) => (m === 'fit_height' ? 'fill_width' : 'fit_height'));
              setZoomPercent(100);
            }}
            className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {fitMode === 'fit_height' ? (
              <>
                <ArrowsOutSimple className="w-4 h-4 text-amber-400" />
                <span>Fill Width</span>
              </>
            ) : (
              <>
                <ArrowsInSimple className="w-4 h-4 text-amber-400" />
                <span>Fit Height</span>
              </>
            )}
          </button>

          <div className="flex items-center h-9 bg-stone-950 border border-stone-700 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.max(50, z - 20))}
              className="px-2 h-full hover:bg-stone-800 text-stone-300 cursor-pointer"
              title="Zoom out"
            >
              <MagnifyingGlassMinus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent(100)}
              className="px-2 h-full font-mono text-xs font-bold text-stone-200 hover:bg-stone-800 cursor-pointer min-w-[46px]"
              title="Reset zoom"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent((z) => Math.min(250, z + 20))}
              className="px-2 h-full hover:bg-stone-800 text-stone-300 cursor-pointer"
              title="Zoom in"
            >
              <MagnifyingGlassPlus className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Responsive Image Viewport */}
      <div className="flex-1 min-h-0 overflow-auto rounded-2xl border border-stone-800 bg-stone-900/60 p-3 flex justify-center items-start">
        {src ? (
          <img
            src={src}
            alt={alt}
            onClick={() => setLightboxOpen(true)}
            title="Click to open full-screen"
            className="rounded-lg bg-white shadow-2xl cursor-zoom-in transition-all"
            style={
              fitMode === 'fill_width'
                ? {
                    width: `${zoomPercent}%`,
                    maxWidth: zoomPercent <= 100 ? '100%' : 'none',
                    height: 'auto',
                  }
                : {
                    maxHeight: zoomPercent === 100 ? '100%' : 'none',
                    height: zoomPercent === 100 ? 'auto' : `${zoomPercent}%`,
                    maxWidth: zoomPercent === 100 ? '100%' : 'none',
                    objectFit: 'contain',
                  }
            }
          />
        ) : (
          <div className="self-center text-center text-stone-400 space-y-2 p-8">
            <WarningCircle className="w-8 h-8 mx-auto text-stone-500" />
            <div className="text-sm">{unavailableLabel}</div>
          </div>
        )}
      </div>

      {footer}

      {lightboxOpen && src && (
        <EfbImageLightbox
          src={src}
          title={lightboxTitle}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
};

export const EfbChartPage: React.FC<{
  data: KneeboardDataPayload;
  chart: KneeboardAirfieldChart;
  chartSrcOverride?: string | null;
}> = ({ data, chart, chartSrcOverride }) => {
  const typeKey = String(chart.type || 'ground').toLowerCase();
  const badgeClass =
    typeKey === 'departure'
      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
      : typeKey === 'arrival'
        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
        : 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  const shortLabel = String(chart.type_short || typeKey).toUpperCase();
  const src = chartSrcOverride || chart.image_base64 || chart.url || '';

  return (
    <EfbImagePageViewer
      src={src}
      alt={chart.title || 'Airfield Chart'}
      lightboxTitle={`${chart.airbase_name || 'Airfield'} — ${chart.title || 'Chart'}`}
      unavailableLabel="Chart image unavailable."
      headerContent={
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
            {typeKey === 'departure' ? (
              <AirplaneTakeoff className="w-5 h-5 text-sky-400" weight="duotone" />
            ) : typeKey === 'arrival' ? (
              <AirplaneLanding className="w-5 h-5 text-emerald-400" weight="duotone" />
            ) : (
              <Images className="w-5 h-5 text-amber-400" weight="duotone" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded-md border font-mono text-[11px] font-bold uppercase ${badgeClass}`}
              >
                {shortLabel}
              </span>
              <span className="font-display font-bold text-base text-stone-100 truncate">
                {chart.airbase_name || 'Airfield'}
                {chart.airbase_icao ? ` (${chart.airbase_icao})` : ''}
              </span>
              {chart.runway && (
                <span className="px-2 py-0.5 rounded-md bg-stone-950 border border-stone-700 font-mono text-xs font-bold text-stone-200">
                  {chart.runways?.length > 1 ? 'RWYS' : 'RWY'} {chart.runway}
                </span>
              )}
            </div>
            <div className="text-xs text-stone-400 truncate">
              {chart.title || 'Airfield Chart'}
              {chart.role_label ? ` · ${chart.role_label}` : ''} · {data.callsign}
            </div>
          </div>
        </div>
      }
      footer={
        chart.notes ? (
          <div className="shrink-0 rounded-xl border border-stone-800 border-l-4 border-l-amber-500 bg-stone-900/90 px-4 py-2.5 text-sm text-stone-300">
            <span className="font-mono text-xs font-bold uppercase tracking-wider text-amber-400 mr-2">
              Chart Notes:
            </span>
            {chart.notes}
          </div>
        ) : null
      }
    />
  );
};

/* ============================================================================
 * 11. EFB STANDARD PAGE (Task Force / Squadron SOP / Airframe Reference)
 * ========================================================================== */
function getStandardScopeStyles(scopeType: string | null | undefined): {
  badgeClass: string;
  iconClass: string;
  label: string;
} {
  switch (scopeType) {
    case 'taskforce':
      return {
        badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
        iconClass: 'text-amber-400',
        label: 'Task Force',
      };
    case 'squadron':
      return {
        badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
        iconClass: 'text-purple-400',
        label: 'Squadron SOP',
      };
    default:
      return {
        badgeClass: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
        iconClass: 'text-teal-400',
        label: 'Airframe Reference',
      };
  }
}

export const EfbStandardPage: React.FC<{
  page: KneeboardStandardPage;
  srcOverride?: string | null;
}> = ({ page, srcOverride }) => {
  const scopeStyles = getStandardScopeStyles(page.scope_type);
  const isImage = page.page_type === 'image';

  const headerContent = (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
        {isImage ? (
          <Images className={`w-5 h-5 ${scopeStyles.iconClass}`} weight="duotone" />
        ) : (
          <BookOpen className={`w-5 h-5 ${scopeStyles.iconClass}`} weight="duotone" />
        )}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-md border font-mono text-[11px] font-bold uppercase ${scopeStyles.badgeClass}`}
          >
            {page.scope_short_label || scopeStyles.label}
          </span>
          <span className="font-display font-bold text-base text-stone-100 truncate">
            {page.title || 'Standard Page'}
          </span>
        </div>
        <div className="text-xs text-stone-400 truncate">
          {scopeStyles.label} · {page.scope_label}
        </div>
      </div>
    </div>
  );

  if (isImage) {
    const src = srcOverride || page.image_base64 || page.url || '';
    return (
      <EfbImagePageViewer
        key={`std-${page.id}`}
        src={src}
        alt={page.title || 'Standard Page'}
        lightboxTitle={`${page.scope_short_label || page.scope_label} — ${page.title || 'Standard Page'}`}
        unavailableLabel="Page image unavailable."
        headerContent={headerContent}
      />
    );
  }

  const markdown = page.content_markdown || '';
  const blokJson =
    page.content_json &&
    typeof page.content_json === 'object' &&
    Array.isArray((page.content_json as { blocks?: unknown }).blocks) &&
    (page.content_json as { blocks: unknown[] }).blocks.length > 0
      ? (page.content_json as unknown as LooseOutputData)
      : null;

  return (
    <div className="flex-1 flex flex-col min-h-0 h-full w-full px-3 sm:px-5 py-3 gap-3">
      <div className="shrink-0 rounded-2xl border border-stone-800 bg-stone-900/95 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        {headerContent}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto rounded-2xl border border-stone-800 bg-stone-900/60 p-4 sm:p-6">
        {blokJson ? (
          (() => {
            const allBlocks = Array.isArray(blokJson.blocks) ? blokJson.blocks : [];
            const segments: Array<
              | { kind: 'blok'; blocks: typeof allBlocks }
              | { kind: 'table'; data: ReturnType<typeof normalizeSearchableTableData> }
            > = [];
            let currentRun: typeof allBlocks = [];

            const flushRun = () => {
              if (currentRun.length > 0) {
                segments.push({ kind: 'blok', blocks: currentRun });
                currentRun = [];
              }
            };

            for (const block of allBlocks) {
              const hasParent = Boolean(
                (block as { parent?: unknown; parentId?: unknown }).parent ||
                  (block as { parent?: unknown; parentId?: unknown }).parentId
              );
              if (block.type === SEARCHABLE_TABLE_BLOCK_TYPE && !hasParent) {
                flushRun();
                segments.push({
                  kind: 'table',
                  data: normalizeSearchableTableData(block.data),
                });
              } else {
                currentRun.push(block);
              }
            }
            flushRun();

            return (
              <div className="space-y-3">
                {segments.map((seg, idx) =>
                  seg.kind === 'table' ? (
                    <SearchableTableView key={`st-${idx}`} data={seg.data} />
                  ) : (
                    <BlokView
                      key={`bv-${idx}`}
                      data={{ ...blokJson, blocks: seg.blocks }}
                      classes={false}
                      toolAttributes
                      className={EFB_BLOK_VIEW_CLASSES}
                    />
                  )
                )}
              </div>
            );
          })()
        ) : markdown.trim() ? (
          <MarkdownViewer content={markdown} />
        ) : page.content_html ? (
          <div
            className={EFB_PROSE_CLASSES}
            dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(page.content_html) }}
          />
        ) : (
          <div className="py-10 text-center text-stone-400 space-y-2">
            <WarningCircle className="w-8 h-8 mx-auto text-stone-500" />
            <div className="text-sm">This page has no content yet.</div>
          </div>
        )}
      </div>
    </div>
  );
};
