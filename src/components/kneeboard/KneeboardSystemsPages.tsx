import React from 'react';
import {
  KneeboardAtisRow,
  KneeboardCommRadio,
  KneeboardDataPayload,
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
  formatHeading3,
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

const wxCatColor = (cat: string): string => {
  const upper = (cat || 'VFR').toUpperCase();
  if (upper === 'LIFR') return BADGE_COLORS.catLifr;
  if (upper === 'IFR') return BADGE_COLORS.catIfr;
  if (upper === 'MVFR') return BADGE_COLORS.catMvfr;
  return BADGE_COLORS.catVfr;
};

export const CmdsPage: React.FC<PageCommonProps> = ({ data, theme, pageNumber, totalPages }) => {
  const palette = getKneeboardPalette(theme);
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
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`CMDS & ELECTRONIC WARFARE · ${data.callsign}`}
        subtitle={
          <>
            Countermeasure Programs, Bingo Reserves &amp; Threat Responses &middot; Plan ID:{' '}
            <strong>{data.identifier}</strong>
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
          CMDS System Specifications &amp; Bingo Reserves
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Chaff Bingo Reserve"
                  value={bingo.ChaffNum != null ? `${bingo.ChaffNum} Chaff` : '10 Chaff (Default)'}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Flare Bingo Reserve"
                  value={bingo.FlaresNum != null ? `${bingo.FlaresNum} Flares` : '10 Flares (Default)'}
                  valueColor={palette.accentAmber}
                />
                {cmdsType === 'F_16C' ? (
                  <>
                    <KneeboardInfoCell
                      palette={palette}
                      label="Audio & Voice Feedback"
                      value={bingo.FDBK ? 'ENABLED (FDBK)' : 'DISABLED'}
                      valueColor={bingo.FDBK ? palette.accentGreen : palette.accentRed}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="Request Counter (REQCTR)"
                      value={bingo.REQCTR ? 'ENABLED' : 'OFF'}
                      valueColor={bingo.REQCTR ? palette.accentGreen : palette.accentRed}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="Inter-Program Delay"
                      value={`${delaySec != null ? delaySec : 2} sec`}
                      valueColor={palette.accentPurple}
                    />
                  </>
                ) : cmdsType === 'FA_18C' ? (
                  <>
                    <KneeboardInfoCell
                      palette={palette}
                      label="AN/ALE-47 Controller"
                      value="OPERATIONAL"
                      valueColor={palette.accentGreen}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="Inter-Program Delay"
                      value={`${delaySec != null ? delaySec : 0} sec`}
                      valueColor={palette.accentPurple}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="DTC Profile Target"
                      value="ALR67/ALE47"
                      mono
                      valueColor={palette.accentBlue}
                    />
                  </>
                ) : (
                  <>
                    <KneeboardInfoCell
                      palette={palette}
                      label="Auto Threat Responses"
                      value="5 Threat Bands Active"
                      valueColor={palette.accentGreen}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="AN/ALE-47 (F-14B Upgrade)"
                      value="AN/ALE-47 Cartridge"
                      valueColor={palette.accentBlue}
                    />
                    <KneeboardInfoCell
                      palette={palette}
                      label="Program Allocation"
                      value="8 Discrete Plans"
                      valueColor={palette.accentPurple}
                    />
                  </>
                )}
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        {cmdsType === 'F_14BU' && autoPrograms.length > 0 ? (
          <>
            <KneeboardSectionTitle palette={palette}>
              Automatic Threat Response &amp; Priority Overrides (RWR Threat Bands)
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '25%')}>THREAT CLASSIFICATION</th>
                    <th style={thStyle(palette, 'center', '20%')}>ASSIGNED PROGRAM</th>
                    <th style={thStyle(palette, 'center', '20%')}>DISPENSE THRESHOLD</th>
                    <th style={thStyle(palette, 'left', '35%')}>TACTICAL RESPONSE PROFILE</th>
                  </tr>
                </thead>
                <tbody>
                  {autoPrograms.map(([tName, tData], idx) => {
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
                    const threshColor =
                      thresh === 3
                        ? palette.accentRed
                        : thresh === 2
                          ? palette.accentAmber
                          : palette.accentBlue;
                    return (
                      <tr
                        key={tName}
                        style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                      >
                        <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                          {tName} Threat
                        </td>
                        <td style={tdStyle(palette, 'center')}>
                          <KneeboardBadge color={BADGE_COLORS.purple} fontSize="9.5px">
                            PROG {pNum}
                          </KneeboardBadge>
                        </td>
                        <td
                          style={{
                            ...tdStyle(palette, 'center'),
                            fontWeight: 700,
                            color: threshColor,
                          }}
                        >
                          {threshLabel}
                        </td>
                        <td
                          style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}
                        >
                          Auto triggers CMDS Program {pNum} when {tName} radars transition to{' '}
                          {threshLabel}.
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        <KneeboardSectionTitle palette={palette}>{programsHeading}</KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '14%')}>PROGRAM</th>
                <th style={thStyle(palette, 'left', '24%')}>LABEL / DESCRIPTION</th>
                {cmdsType === 'FA_18C' ? (
                  <>
                    <th style={thStyle(palette, 'left', '26%')}>CHAFF DISPENSE PARAMETERS</th>
                    <th style={thStyle(palette, 'center', '16%')}>FLARE QTY</th>
                    <th style={thStyle(palette, 'center', '20%')}>TOTAL EXPENDITURE</th>
                  </>
                ) : (
                  <>
                    {cmdsType === 'F_14BU' ? (
                      <th style={thStyle(palette, 'center', '10%')}>PRIORITY</th>
                    ) : null}
                    <th style={thStyle(palette, 'left', '26%')}>CHAFF (BQ &times; BI &middot; SQ &times; SI)</th>
                    <th style={thStyle(palette, 'left', '26%')}>FLARE (BQ &times; BI &middot; SQ &times; SI)</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {programs.length > 0 ? (
                programs.map(([pKey, pCfg], idx) => {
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
                  const priBadge = pri === 1 ? 'CHAFF' : pri === 2 ? 'FLARE' : 'NORM';
                  const priColor = pri === 1 ? '#0284c7' : pri === 2 ? '#d97706' : '#64748b';

                  return (
                    <tr
                      key={pKey}
                      style={{
                        backgroundColor: isBypass
                          ? palette.bypassRowBg
                          : idx % 2 === 1
                            ? palette.zebraBg
                            : 'transparent',
                      }}
                    >
                      <td
                        style={{
                          ...tdStyle(palette, 'center'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: isBypass ? palette.accentRed : palette.accentPurple,
                        }}
                      >
                        {pKey.replace(/_/g, ' ')}
                      </td>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                        {pCfg.label || pKey}
                      </td>
                      {cmdsType === 'FA_18C' ? (
                        <>
                          <td
                            style={{
                              ...tdStyle(palette),
                              fontFamily: FONT_MONO,
                              color: palette.accentBlue,
                            }}
                          >
                            <strong>{cQty}</strong> qty &middot; <strong>{cInt}s</strong> int &middot;{' '}
                            <strong>{cRep}x</strong> rep
                          </td>
                          <td
                            style={{
                              ...tdStyle(palette, 'center'),
                              fontFamily: FONT_MONO,
                              fontWeight: 700,
                              color: fQty > 0 ? palette.accentAmber : palette.textMuted,
                            }}
                          >
                            {fQty > 0 ? `${fQty} / cycle` : 'None'}
                          </td>
                          <td style={{ ...tdStyle(palette, 'center'), fontWeight: 700 }}>
                            <span style={{ color: palette.accentBlue }}>{cQty * cRep} Chaff</span> +{' '}
                            <span style={{ color: palette.accentAmber }}>{fQty} Flare</span>
                          </td>
                        </>
                      ) : (
                        <>
                          {cmdsType === 'F_14BU' ? (
                            <td style={tdStyle(palette, 'center')}>
                              <KneeboardBadge color={priColor} fontSize="9px" padding="2px 5px">
                                {priBadge}
                              </KneeboardBadge>
                            </td>
                          ) : null}
                          <td
                            style={{
                              ...tdStyle(palette),
                              fontFamily: FONT_MONO,
                              fontSize: '10px',
                              color: totalChaff > 0 ? palette.accentBlue : palette.textMuted,
                            }}
                          >
                            {totalChaff > 0
                              ? `${cBQ} BQ @ ${cBI}s · ${cSQ} SQ @ ${cSI}s (${totalChaff} total)`
                              : 'None'}
                          </td>
                          <td
                            style={{
                              ...tdStyle(palette),
                              fontFamily: FONT_MONO,
                              fontSize: '10px',
                              color: totalFlare > 0 ? palette.accentAmber : palette.textMuted,
                            }}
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
                    style={{
                      ...tdStyle(palette, 'center', '12px'),
                      color: palette.textMuted,
                      fontStyle: 'italic',
                    }}
                  >
                    No CMDS programs configured.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardCallout palette={palette} borderColor={BADGE_COLORS.purple}>
          <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
            Electronic Warfare &amp; Countermeasure Guidance:
          </strong>
          <br />
          &bull; <strong>Radar SAM Evasion:</strong> Execute 3-9 line beaming maneuvers with sustained
          chaff dispensing (e.g. MAN 1 / MAN 5 / PROG 5) to break Doppler radar gate locks.
          <br />
          &bull; <strong>IR / MANPADS Threats:</strong> Deploy pre-emptive flare bursts prior to
          rolling into terminal attack dive. Throttle back out of afterburner when evading
          heat-seeking missiles.
          <br />
          &bull; <strong>Bingo Alert:</strong> Maintain minimum reserve to cover transit and recovery
          through hostile air defense umbrellas.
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

export const CommPage: React.FC<
  PageCommonProps & { radioKey: 'comm1' | 'comm2'; radio: KneeboardCommRadio }
> = ({ data, theme, pageNumber, totalPages, radioKey, radio }) => {
  const palette = getKneeboardPalette(theme);
  const label = radioKey === 'comm1' ? 'COMM 1' : 'COMM 2';
  const accentColor = radioKey === 'comm1' ? palette.accentBlue : palette.accentGreen;
  const channels = Array.isArray(radio?.channels) ? radio.channels : [];
  const mids = data.mids_settings;
  const showMids =
    radioKey === 'comm2' &&
    data.has_mids &&
    mids &&
    (mids.mids_a_channel || mids.mids_b_channel || mids.mids_a_name || mids.mids_b_name);

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`${label} RADIO PRESETS · ${data.callsign}`}
        subtitle={
          <>
            Radio: <strong>{radio?.title || label}</strong> &middot; Allowed Bands:{' '}
            <strong>{radio?.bands || 'UHF/VHF'}</strong> &middot; Plan ID:{' '}
            <strong>{data.identifier}</strong>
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
          {label} Tactical Frequency Channel Presets
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'center', '7%')}>CH #</th>
                <th style={thStyle(palette, 'left', '32%')}>AGENCY / NET / STATION</th>
                <th style={thStyle(palette, 'left', '18%')}>FREQUENCY</th>
                <th style={thStyle(palette, 'center', '9%')}>MOD</th>
                <th style={thStyle(palette, 'center', '9%')}>BAND</th>
                <th style={thStyle(palette, 'left', '25%')}>REMARKS &amp; USAGE NOTES</th>
              </tr>
            </thead>
            <tbody>
              {channels.length > 0 ? (
                channels.map((ch, idx) => {
                  const mod = String(ch.modulation || 'AM').toUpperCase();
                  const band = String(ch.band || (radioKey === 'comm1' ? 'UHF' : 'VHF')).toUpperCase();
                  const freqStr = String(ch.frequency || '');
                  const isMidsFreq =
                    mod === 'MIDS' || band === 'MIDS' || freqStr.toUpperCase().includes('MIDS');
                  const isNumericFreq =
                    Boolean(freqStr) && !isMidsFreq && /^\d+(\.\d+)?$/.test(freqStr.trim());
                  const modColor =
                    mod === 'MIDS'
                      ? BADGE_COLORS.mids
                      : mod === 'FM'
                        ? BADGE_COLORS.fm
                        : BADGE_COLORS.am;
                  const bandColor =
                    band === 'MIDS'
                      ? BADGE_COLORS.mids
                      : band === 'VHF'
                        ? BADGE_COLORS.vhf
                        : band === 'HF'
                          ? BADGE_COLORS.hf
                          : BADGE_COLORS.uhf;

                  return (
                    <tr
                      key={idx}
                      style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                    >
                      <td
                        style={{
                          ...tdStyle(palette, 'center', '5px 4px'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: accentColor,
                        }}
                      >
                        {ch.channel ?? idx + 1}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontWeight: 700,
                          color: palette.textPrimary,
                        }}
                      >
                        {ch.name || '---'}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: accentColor,
                          fontSize: '11px',
                        }}
                      >
                        {freqStr || '---'}
                        {isNumericFreq ? (
                          <span
                            style={{
                              fontSize: '8.5px',
                              fontWeight: 400,
                              color: palette.textMuted,
                              marginLeft: '3px',
                            }}
                          >
                            MHz
                          </span>
                        ) : null}
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        <KneeboardBadge color={modColor} fontSize="9px" padding="2px 5px" mono={mod === 'MIDS'}>
                          {mod}
                        </KneeboardBadge>
                      </td>
                      <td style={tdStyle(palette, 'center', '5px 4px')}>
                        <KneeboardBadge color={bandColor} fontSize="9px" padding="2px 5px" mono={band === 'MIDS'}>
                          {band}
                        </KneeboardBadge>
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'left', '5px 6px'),
                          fontSize: '9.5px',
                          color: palette.textMuted,
                        }}
                      >
                        {ch.notes || ch.source || '—'}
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
                    No preset channels configured for {label}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </KneeboardCard>

        {showMids ? (
          <>
            <KneeboardSectionTitle palette={palette} marginTop={14}>
              Link 16 / MIDS Tactical Datalink &amp; Vocal Net Assignments
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '25%')}>NET ASSIGNMENT</th>
                    <th style={thStyle(palette, 'center', '15%')}>MIDS CHANNEL</th>
                    <th style={thStyle(palette, 'left', '30%')}>PRESET / SQUADRON NET</th>
                    <th style={thStyle(palette, 'left', '30%')}>PURPOSE &amp; NOTES</th>
                  </tr>
                </thead>
                <tbody>
                  {mids?.mids_a_channel || mids?.mids_a_name ? (
                    <tr>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentBlue }}>
                        MIDS A (Voice 1 / Net A)
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge color={BADGE_COLORS.am}>
                          CH {mids.mids_a_channel || '44'}
                        </KneeboardBadge>
                      </td>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                        {mids.mids_a_name || 'MIDS A'}
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                        {mids.mids_a_notes || 'Interflight Tactical Datalink'}
                      </td>
                    </tr>
                  ) : null}
                  {mids?.mids_b_channel || mids?.mids_b_name ? (
                    <tr style={{ backgroundColor: palette.zebraBg }}>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentGreen }}>
                        MIDS B (Voice 2 / Net B)
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge color={BADGE_COLORS.vhf}>
                          CH {mids.mids_b_channel || '49'}
                        </KneeboardBadge>
                      </td>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                        {mids.mids_b_name || 'MIDS B'}
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                        {mids.mids_b_notes || 'Package / Tactical Net'}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        <KneeboardCallout palette={palette}>
          {radioKey === 'comm1' ? (
            <>
              <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
                Standard Emergency &amp; Guard Frequencies:
              </strong>
              <br />
              &bull; <strong>UHF Guard:</strong> 243.000 MHz (AM) &bull;{' '}
              <strong>VHF Guard / Civilian Distress:</strong> 121.500 MHz (AM)
              <br />
              &bull; Maintain radio discipline. Check in on designated Agency frequencies with
              Callsign, Flight Size, and Mission Tasking.
            </>
          ) : (
            <>
              <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
                Radio Management Guidance:
              </strong>
              <br />
              &bull; Designate COMM 1 for primary Flight Lead / Agency traffic and COMM 2 for
              Intra-flight, Auxiliary, or Package Tactical Coordination.
            </>
          )}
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

export const RecoveryPage: React.FC<PageCommonProps> = ({
  data,
  theme,
  pageNumber,
  totalPages,
}) => {
  const palette = getKneeboardPalette(theme);
  const rec = data.recovery_pattern;
  if (!rec) return null;

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`RECOVERY PROCEDURE & OVERHEAD PATTERN · ${data.callsign}`}
        subtitle={
          <>
            Airfield Recovery, Overhead Break &amp; Landing Profile &middot; Plan ID:{' '}
            <strong>{data.identifier}</strong>
            {data.theatre_name ? (
              <>
                {' '}
                &middot; Theatre: <strong>{data.theatre_name}</strong>
              </>
            ) : null}
          </>
        }
        badgeText={`${data.flight_rules} RECOVERY`}
        badgeColor={rulesBadgeColor(data.flight_rules)}
        rightMetaLabel="Plan ID"
        rightMetaValue={data.identifier}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <KneeboardSectionTitle palette={palette} marginTop={2}>
          Airfield Recovery Specifications &amp; Pattern Profile
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Recovery Airfield"
                  value={
                    <>
                      {rec.airbase_name}
                      {rec.icao ? (
                        <span style={{ fontSize: '10px', color: palette.textMuted, fontWeight: 400 }}>
                          {' '}
                          ({rec.icao})
                        </span>
                      ) : null}
                    </>
                  }
                  valueColor={palette.accentIndigo}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Active Runway & Inbound Heading"
                  value={`RWY ${rec.runway} · ${formatHeading3(rec.course)}`}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Break Direction & Downwind"
                  value={`${String(rec.turn_direction || 'LEFT').toUpperCase()} BREAK · ${formatHeading3(rec.downwind_heading)}`}
                  valueColor={palette.accentPurple}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Field Elevation"
                  value={`${formatNumber(rec.elevation)} ft MSL`}
                />
              </tr>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Pattern Altitude"
                  value={
                    <>
                      {formatNumber(rec.pattern_alt)} ft MSL{' '}
                      <span style={{ fontSize: '10px', color: palette.textMuted, fontWeight: 400 }}>
                        ({formatNumber(rec.pattern_alt - rec.elevation)}&apos; AGL)
                      </span>
                    </>
                  }
                  valueColor={palette.accentTeal}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Break Altitude & Speed"
                  value={`${formatNumber(rec.break_alt)} ft MSL · ${rec.break_speed} kts`}
                  valueColor={palette.accentAmber}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Tower / Local ATC Frequency"
                  value={rec.tower_freq || 'Tower Direct'}
                  valueColor={palette.accentGreen}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="TACAN / ILS Channel"
                  value={`${rec.tacan ? `TCN ${rec.tacan}` : 'TACAN N/A'}${rec.ils ? ` · ILS ${rec.ils}` : ''}`}
                />
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        {rec.diagram_base64 ? (
          <>
            <KneeboardSectionTitle palette={palette}>
              Tactical Airfield Overhead Pattern Diagram
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette} style={{ padding: '4px', textAlign: 'center' }}>
              <img
                src={rec.diagram_base64}
                alt="Overhead Pattern Diagram"
                style={{
                  width: '100%',
                  maxHeight: '340px',
                  objectFit: 'contain',
                  borderRadius: '4px',
                  display: 'block',
                  backgroundColor: '#ffffff',
                }}
              />
            </KneeboardCard>
          </>
        ) : null}

        <KneeboardSectionTitle palette={palette}>
          Overhead Break Maneuvering &amp; Pilot Action Profile
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'left', '14%')}>STAGE</th>
                <th style={thStyle(palette, 'left', '17%')}>TRACK / HDG</th>
                <th style={thStyle(palette, 'center', '14%')}>TARGET ALT</th>
                <th style={thStyle(palette, 'center', '11%')}>AIRSPEED</th>
                <th style={thStyle(palette, 'left', '15%')}>AIRCRAFT CONFIG</th>
                <th style={thStyle(palette, 'left', '29%')}>PILOT ACTION &amp; COMMS</th>
              </tr>
            </thead>
            <tbody>
              {rec.stages.map((stg, idx) => (
                <tr
                  key={idx}
                  style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                >
                  <td style={tdStyle(palette, 'left', '5px 5px')}>
                    <KneeboardBadge color="#334155" fontSize="9px" padding="2px 5px">
                      {stg.name}
                    </KneeboardBadge>
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 5px'),
                      fontFamily: FONT_MONO,
                      fontWeight: 700,
                    }}
                  >
                    {stg.track}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 5px'),
                      fontFamily: FONT_MONO,
                      fontWeight: 700,
                    }}
                  >
                    {stg.alt}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'center', '5px 5px'),
                      fontFamily: FONT_MONO,
                      fontWeight: 700,
                      color: palette.accentAmber,
                    }}
                  >
                    {stg.speed}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 5px'),
                      fontSize: '9.5px',
                      fontWeight: 700,
                      color: palette.accentIndigo,
                    }}
                  >
                    {stg.config}
                  </td>
                  <td
                    style={{
                      ...tdStyle(palette, 'left', '5px 5px'),
                      fontSize: '9.5px',
                      lineHeight: 1.3,
                    }}
                  >
                    {stg.action}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardCallout palette={palette} borderColor={palette.isDark ? '#ef4444' : '#b91c1c'} fontSize="10px">
          <strong style={{ color: palette.accentRed, textTransform: 'uppercase' }}>
            WAVEOFF, GO-AROUND &amp; EMERGENCY RECOVERY:
          </strong>
          <br />
          &bull; <strong>Waveoff / Fouled Deck:</strong> Advance throttles to MIL/MAX power
          immediately, level wings, pitch 8-10&deg; nose-up. Clean configuration on positive rate.
          Climb to pattern altitude ({formatNumber(rec.pattern_alt)}&apos; MSL), offset to the dead
          side / runway heading, report &ldquo;Waveoff / Going around&rdquo;, and re-enter downwind.
          <br />
          &bull; <strong>Divert / Bingo State:</strong> If fuel reaches Bingo state or airfield goes
          below recovery minimums, execute immediate climb on runway heading to divert altitude and
          proceed to divert airfield.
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

export const SupportPage: React.FC<PageCommonProps> = ({
  data,
  theme,
  pageNumber,
  totalPages,
}) => {
  const palette = getKneeboardPalette(theme);
  const airSupport = data.support_assets.filter(
    (a) => String(a.type || '').toLowerCase() !== 'sam'
  );
  const airDefense = data.support_assets.filter(
    (a) => String(a.type || '').toLowerCase() === 'sam'
  );

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`SUPPORT ASSETS & AIR DEFENSE · ${data.callsign}`}
        subtitle={
          <>
            Tankers, AWACS / C2 &amp; Friendly Air Defense Batteries &middot; Plan ID:{' '}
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
        {airSupport.length > 0 || airDefense.length === 0 ? (
          <>
            <KneeboardSectionTitle palette={palette} marginTop={2}>
              Operational Support Assets (Tanker / AWACS)
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '25%')}>ASSET / CALLSIGN</th>
                    <th style={thStyle(palette, 'center', '14%')}>TYPE</th>
                    <th style={thStyle(palette, 'left', '16%')}>FREQUENCY</th>
                    <th style={thStyle(palette, 'center', '11%')}>TACAN</th>
                    <th style={thStyle(palette, 'left', '14%')}>ALT / SPEED</th>
                    <th style={thStyle(palette, 'left', '20%')}>ORBIT &amp; NOTES</th>
                  </tr>
                </thead>
                <tbody>
                  {airSupport.length > 0 ? (
                    airSupport.map((asset, idx) => {
                      const t = String(asset.type || '').toLowerCase();
                      const badgeLabel =
                        t === 'tanker'
                          ? 'TANKER'
                          : t === 'awacs'
                            ? 'AWACS'
                            : String(asset.type_label || 'ASSET').toUpperCase();
                      const badgeClr =
                        t === 'tanker' ? '#0284c7' : t === 'awacs' ? '#7c3aed' : '#475569';
                      const freq = asset.frequency
                        ? asset.frequency.includes('MHz')
                          ? asset.frequency
                          : `${asset.frequency} MHz`
                        : '—';
                      return (
                        <tr
                          key={idx}
                          style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                        >
                          <td style={tdStyle(palette)}>
                            <div style={{ fontWeight: 700, color: palette.textPrimary }}>
                              {asset.title}
                            </div>
                            {asset.aircraft_type && asset.aircraft_type !== asset.title ? (
                              <div style={{ fontSize: '9px', color: palette.textMuted }}>
                                {asset.aircraft_type}
                              </div>
                            ) : null}
                          </td>
                          <td style={tdStyle(palette, 'center')}>
                            <KneeboardBadge color={badgeClr} fontSize="9px" padding="2px 5px">
                              {badgeLabel}
                            </KneeboardBadge>
                          </td>
                          <td
                            style={{
                              ...tdStyle(palette),
                              fontFamily: FONT_MONO,
                              fontWeight: 700,
                              color: palette.accentBlue,
                            }}
                          >
                            {freq}
                          </td>
                          <td style={tdStyle(palette, 'center')}>
                            {asset.tacan ? (
                              <KneeboardBadge color={BADGE_COLORS.vhf} fontSize="9px" padding="2px 5px">
                                {asset.tacan}
                              </KneeboardBadge>
                            ) : (
                              <span style={{ color: palette.textMuted }}>—</span>
                            )}
                          </td>
                          <td style={{ ...tdStyle(palette), fontSize: '10px' }}>
                            {asset.altitude || asset.speed ? (
                              <>
                                {asset.altitude || ''}
                                {asset.altitude && asset.speed ? ' @ ' : ''}
                                {asset.speed || ''}
                              </>
                            ) : (
                              <span style={{ color: palette.textMuted }}>—</span>
                            )}
                          </td>
                          <td style={{ ...tdStyle(palette), fontSize: '9.5px' }}>
                            {asset.orbit ? (
                              <div style={{ fontWeight: 700, color: palette.textPrimary }}>
                                {asset.orbit}
                              </div>
                            ) : null}
                            {asset.description ? (
                              <div style={{ fontStyle: 'italic', color: palette.textMuted }}>
                                {asset.description}
                              </div>
                            ) : null}
                            {!asset.orbit && !asset.description ? (
                              <span style={{ color: palette.textMuted }}>—</span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan={6}
                        style={{
                          ...tdStyle(palette, 'center', '14px'),
                          color: palette.textMuted,
                          fontStyle: 'italic',
                        }}
                      >
                        No operational support assets currently registered in this theatre.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        {airDefense.length > 0 ? (
          <>
            <KneeboardSectionTitle palette={palette} marginTop={airSupport.length > 0 ? 14 : 2}>
              Friendly Air Defense / SAM Sites
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '24%')}>SITE / CALLSIGN</th>
                    <th style={thStyle(palette, 'center', '11%')}>TYPE</th>
                    <th style={thStyle(palette, 'left', '22%')}>MGRS GRID</th>
                    <th style={thStyle(palette, 'center', '16%')}>RANGE</th>
                    <th style={thStyle(palette, 'left', '27%')}>NOTES</th>
                  </tr>
                </thead>
                <tbody>
                  {airDefense.map((asset, idx) => (
                    <tr
                      key={idx}
                      style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                    >
                      <td style={tdStyle(palette)}>
                        <div style={{ fontWeight: 700, color: palette.textPrimary }}>{asset.title}</div>
                        {asset.sam_name && asset.sam_name !== asset.title ? (
                          <div style={{ fontSize: '9px', color: palette.textMuted }}>
                            {asset.sam_name}
                          </div>
                        ) : null}
                        {asset.sam_rwr ? (
                          <div style={{ fontSize: '8.5px', color: palette.textMuted }}>
                            RWR: {asset.sam_rwr}
                          </div>
                        ) : null}
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge color="#b91c1c" fontSize="9px" padding="2px 5px">
                          AIR DEF
                        </KneeboardBadge>
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          fontSize: '10.5px',
                        }}
                      >
                        {asset.mgrs || '—'}
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        {asset.sam_range ? (
                          <>
                            <div style={{ fontWeight: 700, color: palette.textPrimary }}>
                              {asset.sam_range}
                            </div>
                            {asset.sam_alt_envelope ? (
                              <div style={{ fontSize: '8.5px', color: palette.textMuted }}>
                                {asset.sam_alt_envelope}
                              </div>
                            ) : null}
                          </>
                        ) : (
                          <span style={{ color: palette.textMuted }}>—</span>
                        )}
                      </td>
                      <td style={{ ...tdStyle(palette), fontSize: '9.5px' }}>
                        {asset.frequency ? (
                          <div
                            style={{
                              fontFamily: FONT_MONO,
                              fontWeight: 700,
                              color: palette.accentBlue,
                            }}
                          >
                            {asset.frequency.includes('MHz')
                              ? asset.frequency
                              : `${asset.frequency} MHz`}
                          </div>
                        ) : null}
                        {asset.description ? (
                          <div style={{ fontStyle: 'italic', color: palette.textMuted }}>
                            {asset.description}
                          </div>
                        ) : null}
                        {!asset.frequency && !asset.description ? (
                          <span style={{ color: palette.textMuted }}>—</span>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        <KneeboardCallout palette={palette} borderColor={BADGE_COLORS.purple}>
          <strong style={{ color: palette.textPrimary, textTransform: 'uppercase' }}>
            Support Net Operating Protocols:
          </strong>
          <br />
          &bull; <strong>Air Refueling:</strong> Contact tanker on designated frequency prior to
          anchor entry. Squawk assigned mode and verify boom/probe compatibility.
          <br />
          &bull; <strong>Air Defense / SAM Umbrella:</strong> Maintain strict adherence to Safe
          Transit Corridors and IFF Mode 4 interrogation response.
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

export const WeatherPage: React.FC<PageCommonProps> = ({
  data,
  theme,
  pageNumber,
  totalPages,
}) => {
  const palette = getKneeboardPalette(theme);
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

  return (
    <KneeboardPageShell palette={palette}>
      <KneeboardHeader
        palette={palette}
        title={`ATMOSPHERIC & WEATHER REPORT · ${data.callsign}`}
        subtitle={
          <>
            Source: <strong>{wxSource}</strong>
            {data.theatre_name ? (
              <>
                {' '}
                &middot; Theatre: <strong>{data.theatre_name}</strong>
              </>
            ) : null}
            {wx.weather_name ? (
              <>
                {' '}
                &middot; Conditions: <strong>{wx.weather_name}</strong>
              </>
            ) : null}
          </>
        }
        badgeText={`CAT: ${wxCat}`}
        badgeColor={wxCatColor(wxCat)}
        rightMetaLabel="Plan ID"
        rightMetaValue={data.identifier}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody>
        <div
          style={{
            backgroundColor: palette.weatherBg,
            border: `1px solid ${palette.weatherBorder}`,
            borderLeft: `4px solid ${palette.accent}`,
            padding: '9px 12px',
            borderRadius: '6px',
            marginBottom: '4px',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <strong
              style={{
                color: palette.accentText,
                fontFamily: FONT_MONO,
                textTransform: 'uppercase',
                fontSize: '10px',
                letterSpacing: '0.05em',
              }}
            >
              METAR: Official Meteorological Observation
            </strong>
            {metarSourceLabel ? (
              <span style={{ fontSize: '9.5px', fontWeight: 700, fontFamily: FONT_MONO, color: palette.textMuted }}>
                {metarSourceLabel}
              </span>
            ) : null}
          </div>
          <div
            style={{
              fontFamily: FONT_MONO,
              fontSize: '11.5px',
              color: palette.textPrimary,
              backgroundColor: palette.metarBg,
              border: `1px solid ${palette.border}`,
              borderRadius: '4px',
              padding: '6px 9px',
              marginTop: '6px',
              wordBreak: 'break-word',
            }}
          >
            {wx.raw_metar || data.weather || 'METAR NOT REPORTED'}
          </div>
        </div>

        {atisRows.length > 0 ? (
          <>
            <KneeboardSectionTitle palette={palette}>
              Live Airfield ATIS &amp; Active Runways
            </KneeboardSectionTitle>
            <KneeboardCard palette={palette}>
              <table style={tableStyle(palette)}>
                <thead>
                  <tr>
                    <th style={thStyle(palette, 'left', '24%')}>AIRFIELD</th>
                    <th style={thStyle(palette, 'center', '14%')}>ACTIVE RWY</th>
                    <th style={thStyle(palette, 'left', '20%')}>SURFACE WIND</th>
                    <th style={thStyle(palette, 'left', '16%')}>QNH (ALTIMETER)</th>
                    <th style={thStyle(palette, 'left', '16%')}>QFE (FIELD)</th>
                    <th style={thStyle(palette, 'center', '10%')}>TEMP / VIS</th>
                  </tr>
                </thead>
                <tbody>
                  {atisRows.map((row, idx) => (
                    <tr
                      key={idx}
                      style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                    >
                      <td style={tdStyle(palette)}>
                        <span style={{ marginRight: '5px' }}>
                          <KneeboardBadge
                            color={row.role === 'DEPARTURE' ? BADGE_COLORS.seq1 : BADGE_COLORS.seq2}
                            fontSize="8.5px"
                            padding="2px 5px"
                          >
                            {row.role}
                          </KneeboardBadge>
                        </span>
                        <strong style={{ color: palette.textPrimary }}>{row.label}</strong>
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                        }}
                      >
                        {row.active_runways?.length ? row.active_runways.join(', ') : 'N/R'}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                          color: palette.accentBlue,
                        }}
                      >
                        {row.wind_text || 'N/A'}
                      </td>
                      <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontSize: '10px' }}>
                        {row.qnh_inhg ? (
                          <>
                            <strong>{row.qnh_inhg}</strong>
                            <br />
                            <span style={{ color: palette.textMuted }}>{row.qnh_hpa || ''}</span>
                          </>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontSize: '10px' }}>
                        {row.qfe_inhg ? (
                          <>
                            <strong>{row.qfe_inhg}</strong>
                            <br />
                            <span style={{ color: palette.textMuted }}>{row.qfe_hpa || ''}</span>
                          </>
                        ) : (
                          'N/A'
                        )}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center'),
                          fontFamily: FONT_MONO,
                          fontSize: '10px',
                        }}
                      >
                        {row.temp_c || 'N/A'}
                        <br />
                        <span style={{ color: palette.textMuted }}>{row.vis_km || ''}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </KneeboardCard>
          </>
        ) : null}

        <KneeboardSectionTitle palette={palette}>
          Surface Observations &amp; Atmospheric Pressures
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>
              <tr>
                <KneeboardInfoCell
                  palette={palette}
                  label="Surface Wind"
                  value={wx.surface_wind || 'N/A'}
                  valueColor={palette.accentBlue}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label={wx.dew_c ? 'Temperature / Dew Point' : 'Temperature'}
                  value={
                    <>
                      {wx.temp_c || 'N/A'}
                      {wx.dew_c ? ` / ${wx.dew_c}` : wx.temp_f && wx.temp_f !== 'N/A' ? ` (${wx.temp_f})` : ''}
                    </>
                  }
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Altimeter (QNH)"
                  value={
                    <>
                      {wx.qnh_inhg || 'N/A'}
                      {wx.qnh_hpa && wx.qnh_hpa !== 'N/A' ? ` (${wx.qnh_hpa})` : ''}
                    </>
                  }
                  valueColor={palette.accentAmber}
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Surface Visibility"
                  value={
                    <>
                      {wx.vis_km || 'N/A'}
                      {wx.vis_sm && wx.vis_sm !== 'N/A'
                        ? ` (${wx.vis_sm}${wx.vis_nm ? ` / ${wx.vis_nm}` : ''})`
                        : ''}
                    </>
                  }
                />
                <KneeboardInfoCell
                  palette={palette}
                  label="Lowest Ceiling"
                  value={wx.lowest_ceiling || 'Unlimited (No Ceiling)'}
                />
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardSectionTitle palette={palette}>
          Winds Aloft &amp; Thermal Layers Profile
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'left', '26%')}>ALTITUDE LEVEL</th>
                <th style={thStyle(palette, 'left', '26%')}>WIND VECTOR</th>
                <th style={thStyle(palette, 'left', '22%')}>APPLICATION</th>
                <th style={thStyle(palette, 'left', '26%')}>OPERATIONAL CONSIDERATIONS</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentBlue }}>
                  Surface (Ground / MSL)
                </td>
                <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontWeight: 700 }}>
                  {wx.surface_wind || 'N/A'}
                </td>
                <td style={tdStyle(palette)}>Active Runway Crosswind Check</td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Takeoff &amp; Landing Roll Performance
                </td>
              </tr>
              <tr style={{ backgroundColor: palette.zebraBg }}>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentBlue }}>
                  Low Altitude (2,000m / 6,600 ft)
                </td>
                <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontWeight: 700 }}>
                  {wx.wind_2000 || 'Not Reported'}
                </td>
                <td style={tdStyle(palette)}>Ingress / Holding Speeds</td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Terrain clearance &amp; CAS holding altitudes
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.accentBlue }}>
                  High Altitude (8,000m / 26,000 ft)
                </td>
                <td style={{ ...tdStyle(palette), fontFamily: FONT_MONO, fontWeight: 700 }}>
                  {wx.wind_8000 || 'Not Reported'}
                </td>
                <td style={tdStyle(palette)}>Jet Stream / Transit Speeds</td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Fuel Burn, Tanker Tracks &amp; Weapon Delivery
                </td>
              </tr>
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardSectionTitle palette={palette}>
          Cloud Decks &amp; Ceiling Analysis
          {wx.cloud_preset ? (
            <span style={{ fontWeight: 400, textTransform: 'none', marginLeft: '6px' }}>
              &middot; Preset: {wx.cloud_preset}
            </span>
          ) : null}
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'left', '14%')}>LAYER / CODE</th>
                <th style={thStyle(palette, 'left', '30%')}>COVERAGE &amp; CLOUD TYPE</th>
                <th style={thStyle(palette, 'center', '19%')}>BASE ALTITUDE</th>
                <th style={thStyle(palette, 'center', '22%')}>TOPS / THICKNESS</th>
                <th style={thStyle(palette, 'center', '15%')}>ICING / HAZARD</th>
              </tr>
            </thead>
            <tbody>
              {cloudLayers.length > 0 ? (
                cloudLayers.map((layer, idx) => {
                  const isCb = layer.name.includes('Cumulonimbus');
                  const isHeavy = layer.code === 'OVC' || layer.code === 'BKN';
                  return (
                    <tr
                      key={idx}
                      style={{ backgroundColor: idx % 2 === 1 ? palette.zebraBg : 'transparent' }}
                    >
                      <td style={tdStyle(palette)}>
                        <KneeboardBadge color="#334155" fontSize="9px" padding="2px 5px">
                          {layer.code}
                        </KneeboardBadge>
                      </td>
                      <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                        {layer.name}
                      </td>
                      <td
                        style={{
                          ...tdStyle(palette, 'center'),
                          fontFamily: FONT_MONO,
                          fontWeight: 700,
                        }}
                      >
                        {layer.base_ft ? `${formatNumber(layer.base_ft)} ft MSL` : 'Surface'}
                      </td>
                      <td style={{ ...tdStyle(palette, 'center'), fontFamily: FONT_MONO }}>
                        {layer.tops_ft
                          ? `${formatNumber(layer.tops_ft)} ft (${formatNumber(layer.thickness_ft)} ft thick)`
                          : '---'}
                      </td>
                      <td style={tdStyle(palette, 'center')}>
                        <KneeboardBadge
                          color={isCb ? BADGE_COLORS.ifr : isHeavy ? BADGE_COLORS.fm : BADGE_COLORS.vhf}
                          fontSize="8.5px"
                          padding="2px 5px"
                        >
                          {isCb ? 'SEVERE CONV' : isHeavy ? 'MODERATE' : 'LIGHT / NONE'}
                        </KneeboardBadge>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan={5}
                    style={{
                      ...tdStyle(palette, 'center', '10px'),
                      color: palette.textMuted,
                      fontStyle: 'italic',
                    }}
                  >
                    Clear Skies (SKC / CAVOK) &middot; No active cloud decks or restrictions reported.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </KneeboardCard>

        <KneeboardSectionTitle palette={palette}>
          Environmental Hazards, Precipitation &amp; Visibility Factors
        </KneeboardSectionTitle>
        <KneeboardCard palette={palette}>
          <table style={tableStyle(palette)}>
            <thead>
              <tr>
                <th style={thStyle(palette, 'left', '25%')}>FACTOR</th>
                <th style={thStyle(palette, 'left', '35%')}>OBSERVED CONDITION</th>
                <th style={thStyle(palette, 'left', '40%')}>TACTICAL IMPLICATION</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                  Precipitation
                </td>
                <td
                  style={{
                    ...tdStyle(palette),
                    color:
                      wx.precipitation && wx.precipitation !== 'None'
                        ? palette.accentRed
                        : palette.textBody,
                    fontWeight: wx.precipitation && wx.precipitation !== 'None' ? 700 : 400,
                  }}
                >
                  {wx.precipitation || 'None'}
                </td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Sensor degradation (FLIR / Laser spot track) in moisture
                </td>
              </tr>
              <tr style={{ backgroundColor: palette.zebraBg }}>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                  Fog &amp; Visibility Restrictions
                </td>
                <td style={tdStyle(palette)}>
                  {wx.fog_enabled
                    ? `Fog Active (Vis: ${wx.fog_vis || 'N/A'}, Thick: ${wx.fog_thick || 'N/A'})`
                    : 'None Reported'}
                </td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Approach minimums &amp; instrument recovery requirements
                </td>
              </tr>
              <tr>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                  Dust &amp; Airborne Particulates
                </td>
                <td style={tdStyle(palette)}>{wx.dust_density || 'None / Clear Air'}</td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Visual target identification range at long standoff
                </td>
              </tr>
              <tr style={{ backgroundColor: palette.zebraBg }}>
                <td style={{ ...tdStyle(palette), fontWeight: 700, color: palette.textPrimary }}>
                  Turbulence &amp; Thermal Activity
                </td>
                <td style={tdStyle(palette)}>{wx.turbulence || 'Smooth / None'}</td>
                <td style={{ ...tdStyle(palette), fontSize: '9.5px', color: palette.textMuted }}>
                  Low-altitude bombing accuracy &amp; aerial refueling stability
                </td>
              </tr>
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
