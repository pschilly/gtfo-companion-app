import React from 'react';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';
import {
  KneeboardDataPayload,
  KneeboardPageDescriptor,
  KneeboardTheme,
} from '../../types/kneeboard';
import {
  KneeboardBadge,
  KneeboardCallout,
  KneeboardCard,
  KneeboardContentBody,
  KneeboardFooter,
  KneeboardHeader,
  KneeboardInfoCell,
  KneeboardPageShell,
  KneeboardSectionTitle,
  tableStyle,
  tdStyle,
  thStyle,
} from './KneeboardChrome';
import {
  BADGE_COLORS,
  FONT_MONO,
  formatNumber,
  getKneeboardPalette,
} from './KneeboardTheme';

interface PageCommonProps {
  data: KneeboardDataPayload;
  theme: KneeboardTheme;
  pageNumber: number;
  totalPages: number;
}

const rulesBadgeColor = (rules: string): string => {
  const upper = (rules || 'VFR').toUpperCase();
  return upper === 'IFR' || upper === 'LIFR' ? BADGE_COLORS.ifr : BADGE_COLORS.vfr;
};

const seqBadgeColor = (seq: number): string => {
  if (seq === 2) return BADGE_COLORS.seq2;
  if (seq === 3) return BADGE_COLORS.seq3;
  return BADGE_COLORS.seq1;
};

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

export const SummaryPage: React.FC<
  PageCommonProps & { pages: KneeboardPageDescriptor[] }
> = ({ data, theme, pageNumber, totalPages, pages }) => {
  const palette = getKneeboardPalette(theme);
  const seqEntries = Object.entries(data.route_metrics?.sequence_counts || {});
  const metrics = data.route_metrics || {
    total_distance_nm: 0,
    total_distance_km: 0,
    avg_speed_kts: 350,
    ete_formatted: '00h 00m',
    max_altitude_ft: 0,
    sequence_counts: {},
  };

  const tocEntries = React.useMemo(() => {
    const entries: Array<{
      pageLabel: string;
      color: string;
      title: string;
      scope: string;
    }> = [];

    const firstRouteIdx = pages.findIndex((p) => p.kind === 'route');
    if (firstRouteIdx !== -1) {
      const routeCount = pages.filter((p) => p.kind === 'route').length;
      const start = firstRouteIdx + 1;
      const end = start + routeCount - 1;
      entries.push({
        pageLabel: routeCount > 1 ? `PAGES ${start}–${end}` : `PAGE ${start}`,
        color: palette.accentBlue,
        title: data.is_f14
          ? 'Flight Route Plans & Waypoints'
          : 'Flight Route Sequences & Waypoints',
        scope: `${data.points.length} Waypoints · ${metrics.total_distance_nm} NM · ${data.diverts.length} Recovery/Divert Fields`,
      });
    }

    const targetsIdx = pages.findIndex((p) => p.kind === 'targets');
    if (targetsIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${targetsIdx + 1}`,
        color: palette.accentRed,
        title: 'Target Points & Precision Weapons Delivery',
        scope: `${data.target_points.length} Designated Ground Targets · Ordnance Profiles & Station Assignments`,
      });
    }

    const loadoutIdx = pages.findIndex((p) => p.kind === 'loadout');
    if (loadoutIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${loadoutIdx + 1}`,
        color: palette.accentBlue,
        title: 'Stores, Ordnance & Weapons Loadout',
        scope: `${data.detailed_stations.length > 0 ? `${data.detailed_stations.length} Stations` : 'Aircraft Stores'} · Gun & Countermeasures · Base Warehouse Stock`,
      });
    }

    const cmdsIdx = pages.findIndex((p) => p.kind === 'cmds');
    if (cmdsIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${cmdsIdx + 1}`,
        color: palette.accentPurple,
        title: 'CMDS & Electronic Warfare Profile',
        scope: 'Countermeasure Programs · Chaff/Flare Bingo Reserves · Threat Responses',
      });
    }

    const comm1Idx = pages.findIndex((p) => p.kind === 'comm1');
    if (comm1Idx !== -1) {
      entries.push({
        pageLabel: `PAGE ${comm1Idx + 1}`,
        color: palette.accentBlue,
        title: 'COMM 1 Radio Presets',
        scope: `${data.radios?.comm1?.title || 'COMM 1'} · ${data.radios?.comm1?.bands || 'UHF AM'}`,
      });
    }

    const comm2Idx = pages.findIndex((p) => p.kind === 'comm2');
    if (comm2Idx !== -1) {
      entries.push({
        pageLabel: `PAGE ${comm2Idx + 1}`,
        color: palette.accentGreen,
        title: data.has_mids ? 'COMM 2 Radio Presets & Link 16 / MIDS' : 'COMM 2 Radio Presets',
        scope: `${data.radios?.comm2?.title || 'COMM 2'} · ${data.radios?.comm2?.bands || 'VHF/UHF'}`,
      });
    }

    const recIdx = pages.findIndex((p) => p.kind === 'recovery');
    if (recIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${recIdx + 1}`,
        color: palette.accentIndigo,
        title: 'Recovery Procedure & Overhead Pattern',
        scope: `${data.recovery_pattern?.airbase_name || 'Airfield'} · RWY ${data.recovery_pattern?.runway || '—'}`,
      });
    }

    const supportIdx = pages.findIndex((p) => p.kind === 'support');
    if (supportIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${supportIdx + 1}`,
        color: palette.accentPurple,
        title: 'Support Assets & Friendly Air Defense',
        scope: `${data.support_assets.length} Registered Support / SAM Assets`,
      });
    }

    const weatherIdx = pages.findIndex((p) => p.kind === 'weather');
    if (weatherIdx !== -1) {
      entries.push({
        pageLabel: `PAGE ${weatherIdx + 1}`,
        color: palette.accentAmber,
        title: 'Atmospheric & Weather Report',
        scope: `CAT ${data.detailed_weather?.flight_category || data.flight_rules || 'VFR'} · METAR, ATIS, Winds Aloft & Cloud Decks`,
      });
    }

    const routeMapIndices = pages
      .map((p, idx) => (p.kind === 'route_map' ? idx + 1 : -1))
      .filter((n) => n > 0);
    if (routeMapIndices.length > 0) {
      const start = routeMapIndices[0];
      const end = routeMapIndices[routeMapIndices.length - 1];
      entries.push({
        pageLabel: routeMapIndices.length > 1 ? `PAGES ${start}–${end}` : `PAGE ${start}`,
        color: palette.accentAmber,
        title: 'Tactical Route Maps',
        scope: `${routeMapIndices.length} Route Overview & Leg Map ${routeMapIndices.length === 1 ? 'Page' : 'Pages'}`,
      });
    }

    const chartIndices = pages
      .map((p, idx) => (p.kind === 'chart' ? idx + 1 : -1))
      .filter((n) => n > 0);
    if (chartIndices.length > 0) {
      const start = chartIndices[0];
      const end = chartIndices[chartIndices.length - 1];
      const airfields = Array.from(
        new Set(
          pages
            .filter((p) => p.kind === 'chart' && p.chart?.airbase_name)
            .map((p) => p.chart!.airbase_name!)
        )
      ).join(', ');
      entries.push({
        pageLabel: chartIndices.length > 1 ? `PAGES ${start}–${end}` : `PAGE ${start}`,
        color: palette.accentGreen,
        title: 'Airfield Charts & Plates',
        scope: `${chartIndices.length} ${chartIndices.length === 1 ? 'Chart' : 'Charts'}${airfields ? ` · ${airfields}` : ''} (Ground, Departure & Arrival)`,
      });
    }

    return entries;
  }, [data, metrics.total_distance_nm, pages, palette]);

  const descriptionHtml = React.useMemo(
    () => (data.description_html ? sanitizeRichHtml(data.description_html) : ''),
    [data.description_html]
  );
  const remarksHtml = React.useMemo(
    () => (data.remarks_html ? sanitizeRichHtml(data.remarks_html) : ''),
    [data.remarks_html]
  );

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`FLIGHT PLAN SUMMARY · ${data.callsign}`}
        subtitle={
          <>
            Campaign: <strong>{data.campaign_name}</strong>
            {data.theatre_name ? (
              <>
                {' '}
                &middot; Theatre: <strong>{data.theatre_name}</strong>
              </>
            ) : null}
            {data.squadron_name ? (
              <>
                {' '}
                &middot; Squadron: <strong>{data.squadron_name}</strong>
              </>
            ) : null}
            {data.airframe_name ? (
              <>
                {' '}
                &middot; Airframe: <strong>{data.airframe_name}</strong>
              </>
            ) : null}
          </>
        }
        badgeText={`${data.flight_rules} FLIGHT PLAN`}
        badgeColor={rulesBadgeColor(data.flight_rules)}
        rightMetaLabel="Plan ID"
        rightMetaValue={data.identifier}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <KneeboardSectionTitle palette={palette} marginTop={2}>
          Flight Plan Specifications &amp; Aircraft Configuration
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Home Plate (Departure)"
                  value={data.departure_airfield || 'N/A'}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Launch Time"
                  value={data.launch_time || 'TBD'}
                  valueColor={palette.accentAmber}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Final Recovery (Destination)"
                  value={data.destination_airfield || data.departure_airfield || 'N/A'}
                  valueColor={palette.accentIndigo}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Flight Rules (Conditions)"
                  value={
                    <KneeboardBadge color={rulesBadgeColor(data.flight_rules)}>
                      {data.flight_rules}
                    </KneeboardBadge>
                  }
                />
              </tr>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Assigned Callsign"
                  value={data.callsign}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Flight Plan Airframe"
                  value={data.airframe_name || 'Standard Aircraft'}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Operating Theatre"
                  value={data.theatre_name || '—'}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Flight Fuel State"
                  value={data.formatted_fuel}
                />
              </tr>
              {data.loadout ? (
                <tr>
                  <KneeboardInfoCell
                    palette={palette}
                    label="Aircraft Stores & Weapons Loadout"
                    value={data.loadout}
                    mono
                    colSpan={4}
                  />
                </tr>
              ) : null}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardSectionTitle palette={palette}>
          Route Profile, {data.is_f14 ? 'Plans' : 'Sequences'} &amp; Tactical Navigation Metrics
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Total Route Distance"
                  value={
                    <>
                      {metrics.total_distance_nm} NM{' '}
                      <span style={{ fontSize: '10px', color: palette.textMuted, fontWeight: 400 }}>
                        ({metrics.total_distance_km} km)
                      </span>
                    </>
                  }
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Est. Time Enroute (ETE)"
                  value={
                    <>
                      {metrics.ete_formatted}{' '}
                      <span style={{ fontSize: '10px', color: palette.textMuted, fontWeight: 400 }}>
                        (@ {metrics.avg_speed_kts} kts)
                      </span>
                    </>
                  }
                  valueColor={palette.accentAmber}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Max Planned Altitude"
                  value={
                    metrics.max_altitude_ft > 0
                      ? `${formatNumber(metrics.max_altitude_ft)} ft MSL`
                      : 'As Tasked'
                  }
                />
                <KneeboardInfoCell
                  palette={palette}
                  label={`Route ${data.is_f14 ? 'Plans' : 'Sequences'} & Waypoints`}
                  value={`${seqEntries.length > 0 ? seqEntries.length : 1} ${data.is_f14 ? (seqEntries.length === 1 ? 'Plan' : 'Plans') : 'Seq'} · ${data.points.length} Waypoints`}
                />
              </tr>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  colSpan={2}
                  label={data.is_f14 ? 'Plan Breakdown' : 'Sequence Breakdown'}
                  value={
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '2px' }}>
                      {seqEntries.length > 0 ? (
                        seqEntries.map(([seqKey, count]) => (
                          <KneeboardBadge key={seqKey} color={seqBadgeColor(Number(seqKey))}>
                            {data.is_f14 ? 'PLAN' : 'SEQ'} {seqKey}: {count} WPs
                          </KneeboardBadge>
                        ))
                      ) : (
                        <span style={{ fontSize: '10.5px', color: palette.textMuted, fontWeight: 400 }}>
                          Standard {data.is_f14 ? 'Plan 1' : 'Sequence 1'}
                        </span>
                      )}
                    </div>
                  }
                />
                <KneeboardInfoCell
                  palette={palette}
                  colSpan={2}
                  label="Designated Divert / Recovery Airfields"
                  value={
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '2px' }}>
                      {data.diverts.length > 0 ? (
                        data.diverts.map((div, idx) => (
                          <KneeboardBadge key={idx} color={BADGE_COLORS.divert}>
                            {div.name || 'Divert'}
                            {div.code || div.icao ? ` (${div.code || div.icao})` : ''}
                            {div.tacan ? ` TCN:${div.tacan}` : ''}
                          </KneeboardBadge>
                        ))
                      ) : (
                        <span
                          style={{
                            fontSize: '10.5px',
                            color: palette.textMuted,
                            fontStyle: 'italic',
                            fontWeight: 400,
                          }}
                        >
                          Home Plate Recovery Only
                        </span>
                      )}
                    </div>
                  }
                />
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        {descriptionHtml ? (
          <>
            <KneeboardSectionTitle palette={palette}>
              Tactical Description &amp; Mission Overview
            </KneeboardSectionTitle>
            <div
              style={{
                backgroundColor: palette.panelBg,
                border: `1px solid ${palette.border}`,
                borderLeft: `4px solid ${palette.accent}`,
                padding: '8px 12px',
                borderRadius: '6px',
                fontSize: '10.5px',
                color: palette.calloutText,
                maxHeight: '140px',
                overflow: 'hidden',
              }}
              dangerouslySetInnerHTML={{ __html: descriptionHtml }}
            />
          </>
        ) : null}

        {remarksHtml ? (
          <>
            <KneeboardSectionTitle palette={palette}>
              Pilot Remarks, Special Instructions &amp; Constraints
            </KneeboardSectionTitle>
            <div
              style={{
                backgroundColor: palette.remarksBg,
                border: `1px solid ${palette.remarksBorder}`,
                borderLeft: `4px solid ${palette.accent}`,
                padding: '8px 12px',
                borderRadius: '6px',
                fontSize: '10.5px',
                color: palette.remarksText,
                maxHeight: '140px',
                overflow: 'hidden',
              }}
              dangerouslySetInnerHTML={{ __html: remarksHtml }}
            />
          </>
        ) : null}

        <KneeboardSectionTitle palette={palette}>
          Table of Contents &amp; Document Index
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '14%')}>PAGE</th>
                <th style={thStyle(palette, 'left', '38%')}>SECTION &amp; TOPIC</th>
                <th style={thStyle(palette, 'left', '48%')}>CONTENTS &amp; OPERATIONAL SCOPE</th>
              </tr>
            </thead>
            <tbody>
              {tocEntries.map((entry, idx) => (
                <tr
                  key={entry.title}
                  style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                >
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 6px'),
                      fontFamily: FONT_MONO,
                      fontWeight: 700,
                      fontSize: '10px',
                      color: entry.color,
                    }}
                  >
                    {entry.pageLabel}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 7px'),
                      fontWeight: 700,
                      color: palette.textPrimary,
                    }}
                  >
                    {entry.title}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 7px'),
                      fontSize: '9.5px',
                      color: palette.textMuted,
                    }}
                  >
                    {entry.scope}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </KneeboardCard>
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
      />
    </KneeboardPageShell>
  );
};

export const RoutePage: React.FC<
  PageCommonProps & { slice?: { start: number; end: number; part: number; totalParts: number } }
> = ({ data, theme, pageNumber, totalPages, slice }) => {
  const palette = getKneeboardPalette(theme);
  const start = slice?.start ?? 0;
  const end = slice?.end ?? data.points.length;
  const part = slice?.part ?? 1;
  const totalParts = slice?.totalParts ?? 1;
  const isLastRoutePage = part === totalParts;
  const visiblePoints = data.points.slice(start, end);

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`${data.is_f14 ? 'ROUTE PLANS' : 'ROUTE SEQUENCES'}${totalParts > 1 ? ` (${part}/${totalParts})` : ''} · ${data.callsign}`}
        subtitle={
          <>
            Flight Plan Navigation Route &amp; Waypoints &middot; Plan ID:{' '}
            <strong>{data.identifier}</strong>
            {data.squadron_name ? (
              <>
                {' '}
                &middot; Squadron: <strong>{data.squadron_name}</strong>
              </>
            ) : null}
          </>
        }
        badgeText={`${data.flight_rules} FLIGHT PLAN`}
        badgeColor={rulesBadgeColor(data.flight_rules)}
        rightMetaLabel="Plan ID"
        rightMetaValue={data.identifier}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <KneeboardSectionTitle palette={palette} marginTop={2}>
          Flight Plan Navigation Route ({data.is_f14 ? 'Plans' : 'Sequences'} &amp; Tactical Points)
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '5%')}>#</th>
                <th style={thStyle(palette, 'center', '9%')}>{data.is_f14 ? 'PLAN' : 'SEQ'}</th>
                <th style={thStyle(palette, 'left', '22%')}>WAYPOINT NAME</th>
                <th style={thStyle(palette, 'center', '22%')}>{data.coord_label}</th>
                <th style={thStyle(palette, 'center', '17%')}>MGRS</th>
                <th style={thStyle(palette, 'center', '9%')}>ALT</th>
                <th style={thStyle(palette, 'center', '9%')}>SPD</th>
                <th style={thStyle(palette, 'center', '7%')}>TOT</th>
              </tr>
            </thead>
            <tbody>
              {visiblePoints.length > 0 ? (
                visiblePoints.map((pt, localIdx) => {
                  const globalIdx = start + localIdx;
                  const bg = pt.is_divert
                    ? palette.divertRowBg
                    : localIdx % 2 === 1
                      ? palette.zebraBg
                      : 'transparent';
                  return (
                    <tr key={globalIdx} style={{ backgroundColor: bg }}>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: palette.accentBlue,
                        }}
                      >
                        {globalIdx + 1}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        {pt.is_divert ? (
                          <KneeboardBadge color={BADGE_COLORS.divert} fontSize="9px" padding="2px 5px">
                            DIVERT
                          </KneeboardBadge>
                        ) : (
                          <KneeboardBadge
                            color={seqBadgeColor(pt.resolved_sequence)}
                            fontSize="9px"
                            padding="2px 5px"
                          >
                            {data.is_f14 ? 'PLAN' : 'SEQ'} {pt.resolved_sequence}
                          </KneeboardBadge>
                        )}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontWeight: 700,
                          color: palette.textPrimary,
                        }}
                      >
                        <div>{pt.display_name}</div>
                        {pt.remarks ? (
                          <div
                            style={{
                              fontSize: '9px',
                              fontWeight: 400,
                              fontStyle: 'italic',
                              color: palette.textMuted,
                              marginTop: '1px',
                            }}
                          >
                            Remarks: {pt.remarks}
                          </div>
                        ) : null}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontSize: '10px',
                        }}
                      >
                        {pt.formatted_coord}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontSize: '10px',
                          fontWeight: 700,
                        }}
                      >
                        {pt.mgrs || '---'}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        {pt.alt ? `${formatNumber(pt.alt)} ft` : '---'}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        {pt.speed ? `${pt.speed} kts` : '---'}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        {pt.tot ? `M+${pt.tot}` : '---'}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    style={{
                      ...tdStyle(palette, 'center', '12px'),
                      color: palette.textMuted,
                      fontStyle: 'italic',
                    }}
                  >
                    No navigation waypoints defined.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </KneeboardCard>

        {isLastRoutePage && data.is_f14 && data.lantirn_points.length > 0 ? (
          <>
            <KneeboardSectionTitle palette={palette} marginTop={14}>
              LANTIRN Designation Targets (F-14BU Cartridge Additional Points)
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'center', '5%')}>#</th>
                    <th style={thStyle(palette, 'center', '12%')}>PLAN</th>
                    <th style={thStyle(palette, 'left', '22%')}>TARGET / DESIGNATION</th>
                    <th style={thStyle(palette, 'center', '23%')}>{data.coord_label}</th>
                    <th style={thStyle(palette, 'center', '18%')}>MGRS</th>
                    <th style={thStyle(palette, 'center', '10%')}>ELEV</th>
                    <th style={thStyle(palette, 'center', '10%')}>TYPE</th>
                  </tr>
                </thead>
                <tbody>
                  {data.lantirn_points.map((lp, idx) => (
                    <tr key={idx} style={{ backgroundColor: palette.lantirnRowBg }}>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontWeight: 700,
                          color: palette.accentPurple,
                        }}
                      >
                        {idx + 1}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        <KneeboardBadge color={BADGE_COLORS.mids} fontSize="9px" padding="2px 5px">
                          PLAN {lp.resolved_sequence}
                        </KneeboardBadge>
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontWeight: 700,
                          color: palette.accentPurple,
                        }}
                      >
                        {lp.display_name}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontSize: '10px',
                        }}
                      >
                        {lp.formatted_coord}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontSize: '10px',
                          fontWeight: 700,
                        }}
                      >
                        {lp.mgrs || '---'}
                      </td>
                      <td style={{ ...tdStyle(palette, 'center', '5px 4px'), fontWeight: 700 }}>
                        {lp.alt ? `${formatNumber(lp.alt)} ft` : '---'}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        <KneeboardBadge color={BADGE_COLORS.mids} fontSize="8.5px" padding="2px 5px">
                          LANTIRN
                        </KneeboardBadge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        {isLastRoutePage ? (
          <>
            <KneeboardSectionTitle palette={palette} marginTop={14}>
              Recovery &amp; Divert Airfields (Home Plate &amp; Alternates)
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '25%')}>AIRFIELD / STATION</th>
                    <th style={thStyle(palette, 'center', '14%')}>TYPE</th>
                    <th style={thStyle(palette, 'left', '15%')}>ICAO / ELEV</th>
                    <th style={thStyle(palette, 'center', '12%')}>TACAN</th>
                    <th style={thStyle(palette, 'left', '16%')}>ATC / TOWER FREQ</th>
                    <th style={thStyle(palette, 'left', '18%')}>REMARKS &amp; RUNWAYS</th>
                  </tr>
                </thead>
                <tbody>
                  {data.departure_airfield ? (
                    <tr>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentBlue }}>
                        {data.departure_airfield}
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge color={BADGE_COLORS.seq1} fontSize="9px" padding="2px 5px">
                          HOME PLATE
                        </KneeboardBadge>
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px' }}>Primary Launch Base</td>
                      <td style={{ ...tdStyle(palette, 'center'), color: palette.textMuted }}>—</td>
                      <td
                        style={{
                          ...tdStyle(palette),
                          fontFamily: FONT_MONO,
                          color: palette.accentBlue,
                          fontSize: '9.5px',
                        }}
                      >
                        Check Tower Net
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                        Departure runway in effect
                      </td>
                    </tr>
                  ) : null}

                  {data.destination_airfield &&
                  data.destination_airfield !== data.departure_airfield ? (
                    <tr style={{ backgroundColor: palette.zebraBg }}>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentIndigo }}>
                        {data.destination_airfield}
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge color={BADGE_COLORS.seq2} fontSize="9px" padding="2px 5px">
                          DESTINATION
                        </KneeboardBadge>
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px' }}>Primary Recovery Field</td>
                      <td style={{ ...tdStyle(palette, 'center'), color: palette.textMuted }}>—</td>
                      <td
                        style={{
                          ...tdStyle(palette),
                          fontFamily: FONT_MONO,
                          color: palette.accentBlue,
                          fontSize: '9.5px',
                        }}
                      >
                        Check Tower Net
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                        Destination recovery runway
                      </td>
                    </tr>
                  ) : null}

                  {data.diverts.map((div, dIdx) => {
                    const elev = div.elevation || div.alt;
                    const rwyStr = formatDivertRunways(div.runways);
                    return (
                      <tr
                        key={dIdx}
                        style={{ backgroundColor: dIdx % 2 === 0 ? palette.zebraBg : 'transparent' }}
                      >
                        <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                          {div.name || 'Divert Airfield'}
                        </td>
                        <td style={tdStyle(palette, 'center')}>
                          <KneeboardBadge color={BADGE_COLORS.divert} fontSize="9px" padding="2px 5px">
                            DIVERT
                          </KneeboardBadge>
                        </td>
                        <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontSize: '9.5px' }}>
                          <strong>{div.code || div.icao || '---'}</strong>
                          {elev ? ` (${elev} ft)` : ''}
                        </td>
                        <td style={tdStyle(palette, 'center')}>
                          {div.tacan ? (
                            <KneeboardBadge color={BADGE_COLORS.vhf} fontSize="9px" padding="2px 5px">
                              {div.tacan}
                            </KneeboardBadge>
                          ) : (
                            <span style={{ color: palette.textMuted }}>—</span>
                          )}
                        </td>
                        <td
                          style={{
                            ...tdStyle(palette),
                            fontFamily: FONT_MONO,
                            color: palette.accentBlue,
                            fontSize: '9.5px',
                          }}
                        >
                          {formatDivertFreqs(div.frequencies)}
                        </td>
                        <td
                          style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}
                        >
                          {rwyStr || div.notes || 'Alternate Recovery Field'}
                        </td>
                      </tr>
                    );
                  })}

                  {!data.departure_airfield &&
                  !data.destination_airfield &&
                  data.diverts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        style={{
                          ...tdStyle(palette, 'center', '12px'),
                          color: palette.textMuted,
                          fontStyle: 'italic',
                        }}
                      >
                        No specific Home Plate or Divert Airfields designated.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
      />
    </KneeboardPageShell>
  );
};

export const TargetsPage: React.FC<PageCommonProps> = ({
  data,
  theme,
  pageNumber,
  totalPages,
}) => {
  const palette = getKneeboardPalette(theme);

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`TARGET POINTS & WEAPONS DELIVERY · ${data.callsign}`}
        subtitle={
          <>
            Campaign: <strong>{data.campaign_name}</strong>
            {data.theatre_name ? (
              <>
                {' '}
                &middot; Theatre: <strong>{data.theatre_name}</strong>
              </>
            ) : null}
            {data.airframe_name ? (
              <>
                {' '}
                &middot; Airframe: <strong>{data.airframe_name}</strong>
              </>
            ) : null}{' '}
            &middot; Plan ID: <strong>{data.identifier}</strong>
          </>
        }
        badgeText="STRIKE TARGETS"
        badgeColor={BADGE_COLORS.ifr}
        rightMetaLabel="Targets"
        rightMetaValue={String(data.target_points.length)}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <KneeboardSectionTitle palette={palette} marginTop={2}>
          Designated Ground Target Points &amp; Precision Weapons Release Parameters
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '4%')}>#</th>
                <th style={thStyle(palette, 'left', '18%')}>TARGET NAME</th>
                <th style={thStyle(palette, 'center', '12%')}>WEAPON</th>
                <th style={thStyle(palette, 'center', '9%')}>STA</th>
                <th style={thStyle(palette, 'center', '19%')}>{data.coord_label} (LLDM)</th>
                <th style={thStyle(palette, 'center', '15%')}>MGRS</th>
                <th style={thStyle(palette, 'center', '8%')}>ELEV</th>
                <th style={thStyle(palette, 'center', '8%')}>DROP</th>
                <th style={thStyle(palette, 'center', '7%')}>HDG</th>
              </tr>
            </thead>
            <tbody>
              {data.target_points.map((tgt, idx) => (
                <tr key={idx} style={{ backgroundColor: palette.targetRowBg }}>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 4px'),
                      fontWeight: 700,
                      color: palette.accentRed,
                    }}
                  >
                    {idx + 1}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 6px'),
                      fontWeight: 700,
                      color: palette.accentRed,
                    }}
                  >
                    <div>{tgt.display_name}</div>
                    {tgt.remarks ? (
                      <div
                        style={{
                          fontSize: '9px',
                          fontWeight: 400,
                          fontStyle: 'italic',
                          color: palette.textMuted,
                        }}
                      >
                        {tgt.remarks}
                      </div>
                    ) : null}
                  </td>
                  <td style={tdStyle(palette, 'center', '5px 4px')}>
                    <KneeboardBadge color="#0369a1" fontSize="9px" padding="2px 5px">
                      {tgt.weapon}
                    </KneeboardBadge>
                  </td>
                  <td style={tdStyle(palette, 'center', '5px 4px')}>
                    <KneeboardBadge color={BADGE_COLORS.purple} fontSize="9px" padding="2px 5px">
                      {tgt.station_label}
                    </KneeboardBadge>
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 4px'),
                      fontFamily: FONT_MONO,
                      fontSize: '9.5px',
                    }}
                  >
                    {tgt.ddm}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 4px'),
                      fontFamily: FONT_MONO,
                      fontSize: '9.5px',
                      fontWeight: 700,
                    }}
                  >
                    {tgt.mgrs || '---'}
                  </td>
                  <td style={{ ...tdStyle(palette, 'center', '5px 4px'), fontWeight: 700 }}>
                    {tgt.elev != null ? `${formatNumber(tgt.elev)} ft` : '---'}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 4px'),
                      color: palette.accentBlue,
                      fontWeight: 700,
                    }}
                  >
                    {tgt.drop_alt != null ? `${formatNumber(tgt.drop_alt)} ft` : '---'}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 4px'),
                      color: palette.accentAmber,
                      fontWeight: 700,
                    }}
                  >
                    {tgt.attack_heading != null ? `${tgt.attack_heading}°` : '---'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardCallout palette={palette} borderColor="#dc2626" marginTop={14}>
          <strong style={{ color: palette.accentRed, textTransform: 'uppercase' }}>
            Air-to-Ground Tactical Delivery Guidance:
          </strong>
          <br />
          &bull; <strong>JDAM / Precision Release:</strong> Verify aircraft system alignment (GPS/INS
          quality) prior to IP ingress. Release within designated Launch Acceptability Region (LAR).
          <br />
          &bull; <strong>Target Coordinates:</strong> Confirm Target Elevation against terrain contour
          chart before terminal weapon consent. Cross-check MGRS and Lat/Long coordinates.
          {data.is_f14 ? (
            <>
              <br />
              &bull; <strong>F-14 Tomcat Station Assignment:</strong> Targets mapped to belly stations
              3 &amp; 6 (Forward) or 4 &amp; 5 (Aft) sync directly to DTC cartridge memory registers.
            </>
          ) : null}
        </KneeboardCallout>
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
      />
    </KneeboardPageShell>
  );
};

export const LoadoutPage: React.FC<PageCommonProps> = ({
  data,
  theme,
  pageNumber,
  totalPages,
}) => {
  const palette = getKneeboardPalette(theme);

  const stockBadgeColor = (badge?: string): string => {
    if (badge === 'badge-in-stock') return BADGE_COLORS.inStock;
    if (badge === 'badge-unlimited') return BADGE_COLORS.unlimited;
    if (badge === 'badge-out-of-stock') return BADGE_COLORS.outOfStock;
    return BADGE_COLORS.clean;
  };

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`STORES, ORDNANCE & WEAPONS LOADOUT · ${data.callsign}`}
        subtitle={
          <>
            Airframe: <strong>{data.airframe_name || 'Standard Aircraft'}</strong> &middot;
            Departure Airbase: <strong>{data.departure_airfield || 'Home Plate'}</strong> &middot;
            Plan ID: <strong>{data.identifier}</strong>
            {data.squadron_name ? (
              <>
                {' '}
                &middot; Squadron: <strong>{data.squadron_name}</strong>
              </>
            ) : null}
          </>
        }
        badgeText={`${data.flight_rules} FLIGHT PLAN`}
        badgeColor={rulesBadgeColor(data.flight_rules)}
        rightMetaLabel="Plan ID"
        rightMetaValue={data.identifier}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <KneeboardSectionTitle palette={palette} marginTop={2}>
          Aircraft Configuration, Gun &amp; Countermeasures
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Assigned Airframe"
                  value={data.airframe_name || 'Aircraft'}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Gun & Ammunition"
                  value={data.gun_loadout || 'Standard Internal Cannon'}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Countermeasures"
                  value={data.countermeasures_loadout || 'Standard Chaff / Flare'}
                  valueColor={palette.accentPurple}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Planned Fuel State"
                  value={data.formatted_fuel}
                  valueColor={palette.accentAmber}
                />
              </tr>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Compiled Stores Summary"
                  value={data.loadout || 'Clean Configuration'}
                  mono
                  colSpan={4}
                />
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        {data.loadout_image_base64 ? (
          <KneeboardCard
            palette={palette}
            style={{
              textAlign: 'center',
              margin: '10px 0 0 0',
              padding: '8px',
            }}
          >
            <img
              src={data.loadout_image_base64}
              alt="Aircraft Loadout Diagram"
              style={{
                maxHeight: '165px',
                maxWidth: '580px',
                width: 'auto',
                height: 'auto',
                display: 'inline-block',
              }}
            />
          </KneeboardCard>
        ) : null}

        <KneeboardSectionTitle palette={palette}>
          Pylon / Station Loadout &amp; Departure Base Logistics Stock
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '8%')}>STA #</th>
                <th style={thStyle(palette, 'left', '22%')}>STATION NAME / LOCATION</th>
                <th style={thStyle(palette, 'center', '10%')}>TYPE</th>
                <th style={thStyle(palette, 'left', '32%')}>MOUNTED STORE / WEAPON / POD</th>
                <th style={thStyle(palette, 'center', '13%')}>CATEGORY</th>
                <th style={thStyle(palette, 'center', '15%')}>WAREHOUSE STOCK</th>
              </tr>
            </thead>
            <tbody>
              {data.detailed_stations.length > 0 ? (
                data.detailed_stations.map((sta, idx) => {
                  const isClean = Boolean(sta.is_clean);
                  return (
                    <tr
                      key={idx}
                      style={{
                        backgroundColor: isClean || idx % 2 === 1 ? palette.zebraBg : 'transparent',
                      }}
                    >
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 5px'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: isClean ? palette.textMuted : palette.accentBlue,
                        }}
                      >
                        {sta.number ?? sta.short_name}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontWeight: 700,
                          color: isClean ? palette.textMuted : palette.textPrimary,
                        }}
                      >
                        {sta.name || `Station ${sta.number}`}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontSize: '9px',
                          textTransform: 'uppercase',
                          color: palette.textMuted,
                        }}
                      >
                        {sta.type || 'pylon'}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontWeight: isClean ? 400 : 700,
                          color: isClean ? palette.textMuted : palette.textPrimary,
                        }}
                      >
                        {sta.store_name || 'Clean / Empty'}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontSize: '9.5px',
                          color: palette.textMuted,
                        }}
                      >
                        {sta.category || 'Clean'}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        <KneeboardBadge
                          color={stockBadgeColor(sta.stock_status?.badge)}
                          fontSize="9px"
                          padding="2px 5px"
                        >
                          {sta.stock_status?.label || 'CLEAN'}
                        </KneeboardBadge>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={6}
                    style={{
                      ...tdStyle(palette, 'center', '12px'),
                      color: palette.textMuted,
                      fontStyle: 'italic',
                    }}
                  >
                    No detailed station configuration available for this airframe.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardCallout palette={palette} borderColor={BADGE_COLORS.vhf}>
          <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
            Departure Base Logistics &amp; Warehouse Verification:
          </strong>
          <br />
          &bull; <strong>Airbase:</strong>{' '}
          {data.departure_warehouse?.resolved_airbase || data.departure_airfield || 'Departure Field'}{' '}
          &mdash;{' '}
          {data.departure_warehouse?.is_unlimited
            ? 'All stores verified UNLIMITED inventory.'
            : 'Stock availability cross-referenced with DCS server airbase warehouse inventory.'}
          <br />
          &bull; Verify gross weight, asymmetric drag index, and center-of-gravity limitations prior
          to catapult launch or takeoff roll.
        </KneeboardCallout>
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
      />
    </KneeboardPageShell>
  );
};
