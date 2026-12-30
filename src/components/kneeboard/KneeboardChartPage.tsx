import React from 'react';
import {
  KneeboardAirfieldChart,
  KneeboardDataPayload,
  KneeboardTheme,
} from '../../types/kneeboard';
import { RouteScreenshotChunk } from '../../views/campaigns/map/mapScreenshot';
import {
  KneeboardCallout,
  KneeboardContentBody,
  KneeboardFooter,
  KneeboardHeader,
  KneeboardPageShell,
} from './KneeboardChrome';
import {
  BADGE_COLORS,
  getKneeboardPalette,
  KNEEBOARD_PAGE_HEIGHT,
  KNEEBOARD_PAGE_WIDTH,
} from './KneeboardTheme';

export const AirfieldChartPage: React.FC<{
  data: KneeboardDataPayload;
  chart: KneeboardAirfieldChart;
  chartSrcOverride?: string | null;
  theme: KneeboardTheme;
  pageNumber: number;
  totalPages: number;
}> = ({ data, chart, chartSrcOverride, theme, pageNumber, totalPages }) => {
  const palette = getKneeboardPalette(theme);
  const typeKey = String(chart.type || 'ground').toLowerCase();
  const badgeColor =
    typeKey === 'departure'
      ? BADGE_COLORS.departure
      : typeKey === 'arrival'
        ? BADGE_COLORS.arrival
        : BADGE_COLORS.ground;
  const shortLabel = String(chart.type_short || typeKey).toUpperCase();
  const abName = String(chart.airbase_name || 'AIRFIELD').toUpperCase();
  const abIcao = chart.airbase_icao ? ` (${String(chart.airbase_icao).toUpperCase()})` : '';
  const src = chartSrcOverride || chart.image_base64 || chart.url || '';

  return (
    <KneeboardPageShell palette={palette} compact>
      <KneeboardHeader
        palette={palette}
        compact
        title={`${shortLabel} CHART · ${abName}${abIcao}`}
        subtitle={
          <>
            <strong>{chart.title || 'Airfield Chart'}</strong>
            {chart.runway ? (
              <>
                {' '}
                | {chart.runways?.length > 1 ? 'RWYS' : 'RWY'} <strong>{chart.runway}</strong>
              </>
            ) : null}
            {chart.role_label ? <> | {chart.role_label.toUpperCase()}</> : null}
          </>
        }
        badgeText={shortLabel}
        badgeColor={badgeColor}
        rightMetaLabel="Callsign"
        rightMetaValue={data.callsign}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody compact>
        <div
          style={{
            flex: '1 1 0%',
            minHeight: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {src ? (
            <img
              src={src}
              alt={chart.title || 'Airfield Chart'}
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
              }}
            />
          ) : (
            <div style={{ color: palette.textMuted, fontSize: '13px', fontStyle: 'italic' }}>
              Chart image unavailable.
            </div>
          )}
        </div>

        {chart.notes ? (
          <KneeboardCallout
            palette={palette}
            borderColor={badgeColor}
            marginTop={6}
            fontSize="10px"
            compact
          >
            <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
              Chart Notes:{' '}
            </strong>
            {chart.notes}
          </KneeboardCallout>
        ) : null}
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
        compact
      />
    </KneeboardPageShell>
  );
};

export const RouteMapPage: React.FC<{
  chunk: RouteScreenshotChunk;
  theme: KneeboardTheme;
}> = ({ chunk, theme }) => {
  const palette = getKneeboardPalette(theme);
  return (
    <div
      style={{
        width: `${KNEEBOARD_PAGE_WIDTH}px`,
        height: `${KNEEBOARD_PAGE_HEIGHT}px`,
        backgroundColor: palette.bg,
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <img
        src={chunk.dataUrl}
        alt={chunk.label}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </div>
  );
};
