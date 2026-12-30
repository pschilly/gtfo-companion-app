import React from 'react';
import {
  FONT_MONO,
  FONT_SANS,
  hexToRgba,
  KNEEBOARD_PAGE_HEIGHT,
  KNEEBOARD_PAGE_WIDTH,
  KneeboardPalette,
} from './KneeboardTheme';

export const KneeboardPageShell: React.FC<{
  palette: KneeboardPalette;
  compact?: boolean;
  children: React.ReactNode;
}> = ({ palette, children }) => (
  <div
    style={{
      width: `${KNEEBOARD_PAGE_WIDTH}px`,
      height: `${KNEEBOARD_PAGE_HEIGHT}px`,
      backgroundColor: palette.bg,
      color: palette.textBody,
      fontFamily: FONT_SANS,
      fontSize: '12px',
      lineHeight: 1.35,
      boxSizing: 'border-box',
      padding: 0,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      position: 'relative',
    }}
  >
    {children}
  </div>
);

export const KneeboardContentBody: React.FC<{
  compact?: boolean;
  children: React.ReactNode;
}> = ({ compact = false, children }) => (
  <div
    style={{
      flex: '1 1 0%',
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column',
      padding: compact ? '6px 12px 6px 12px' : '14px 22px 12px 22px',
      overflow: 'hidden',
    }}
  >
    {children}
  </div>
);

export const KneeboardCard: React.FC<{
  palette: KneeboardPalette;
  children: React.ReactNode;
  style?: React.CSSProperties;
}> = ({ palette, children, style }) => (
  <div
    style={{
      backgroundColor: palette.panelBg,
      border: `1px solid ${palette.border}`,
      borderRadius: '8px',
      overflow: 'hidden',
      flexShrink: 0,
      ...style,
    }}
  >
    {children}
  </div>
);

export const KneeboardBadge: React.FC<{
  color: string;
  children: React.ReactNode;
  mono?: boolean;
  fontSize?: string;
  padding?: string;
}> = ({ color, children, mono = true, fontSize = '9.5px', padding = '2px 6px' }) => (
  <span
    style={{
      display: 'inline-block',
      backgroundColor: color,
      color: '#ffffff',
      fontWeight: 700,
      fontSize,
      padding,
      borderRadius: '4px',
      lineHeight: 1.25,
      letterSpacing: '0.03em',
      fontFamily: mono ? FONT_MONO : FONT_SANS,
      whiteSpace: 'nowrap',
    }}
  >
    {children}
  </span>
);

function getHeaderPillTextColor(badgeColor: string, isDark: boolean): string {
  const normalized = badgeColor.toLowerCase();
  if (isDark) {
    if (normalized === '#f59e0b' || normalized === '#d97706') return '#fbbf24';
    if (normalized === '#0284c7') return '#7dd3fc';
    if (normalized === '#059669' || normalized === '#16a34a') return '#6ee7b7';
    if (normalized === '#dc2626' || normalized === '#b91c1c') return '#fca5a5';
    if (normalized === '#9333ea' || normalized === '#7e22ce' || normalized === '#7c3aed') {
      return '#d8b4fe';
    }
    return '#fbbf24';
  }
  if (normalized === '#f59e0b' || normalized === '#d97706') return '#b45309';
  if (normalized === '#0284c7') return '#0369a1';
  if (normalized === '#059669' || normalized === '#16a34a') return '#047857';
  if (normalized === '#dc2626' || normalized === '#b91c1c') return '#991b1b';
  if (normalized === '#9333ea' || normalized === '#7e22ce' || normalized === '#7c3aed') {
    return '#6b21a8';
  }
  return '#b45309';
}

export const KneeboardHeader: React.FC<{
  palette: KneeboardPalette;
  title: string;
  subtitle: React.ReactNode;
  badgeText: string;
  badgeColor: string;
  rightMetaLabel: string;
  rightMetaValue: string;
  logoBase64?: string | null;
  squadronLogoBase64?: string | null;
  compact?: boolean;
}> = ({
  palette,
  title,
  subtitle,
  badgeText,
  badgeColor,
  rightMetaLabel,
  rightMetaValue,
  logoBase64,
  squadronLogoBase64,
  compact = false,
}) => {
  const pillText = getHeaderPillTextColor(badgeColor, palette.isDark);
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '14px',
        backgroundColor: palette.panelBg,
        borderTop: `5px solid ${palette.accent}`,
        borderBottom: `2px solid ${palette.border}`,
        padding: compact ? '8px 18px' : '12px 22px',
        minHeight: compact ? '68px' : '82px',
        boxSizing: 'border-box',
        flexShrink: 0,
      }}
    >
      {logoBase64 ? (
        <img
          src={logoBase64}
          alt="GTFO Logo"
          style={{
            height: compact ? '38px' : '46px',
            width: 'auto',
            display: 'block',
            flexShrink: 0,
          }}
        />
      ) : null}

      <div style={{ flex: '1 1 0%', minWidth: 0 }}>
        <div
          style={{
            fontSize: compact ? '18px' : '21px',
            fontWeight: 700,
            fontFamily: FONT_SANS,
            color: palette.textPrimary,
            letterSpacing: '0.02em',
            textTransform: 'uppercase',
            lineHeight: 1.15,
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: '11px',
            fontWeight: 600,
            fontFamily: FONT_MONO,
            color: palette.textMuted,
            marginTop: '4px',
            lineHeight: 1.3,
          }}
        >
          {subtitle}
        </div>
      </div>

      {squadronLogoBase64 ? (
        <img
          src={squadronLogoBase64}
          alt="Squadron Patch"
          style={{
            maxHeight: compact ? '38px' : '46px',
            maxWidth: '54px',
            width: 'auto',
            borderRadius: '4px',
            display: 'block',
            flexShrink: 0,
          }}
        />
      ) : null}

      <div
        style={{
          textAlign: 'right',
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '4px',
        }}
      >
        <span
          style={{
            display: 'inline-block',
            padding: '4px 11px',
            borderRadius: '6px',
            border: `1.5px solid ${badgeColor}`,
            backgroundColor: hexToRgba(badgeColor, palette.isDark ? 0.18 : 0.13),
            color: pillText,
            fontFamily: FONT_MONO,
            fontWeight: 700,
            fontSize: '11px',
            letterSpacing: '0.04em',
            lineHeight: 1.2,
            whiteSpace: 'nowrap',
          }}
        >
          {badgeText}
        </span>
        <div
          style={{
            fontSize: '10px',
            fontFamily: FONT_MONO,
            fontWeight: 600,
            color: palette.textMuted,
          }}
        >
          {rightMetaLabel.toUpperCase()}:{' '}
          <strong style={{ color: palette.textPrimary }}>{rightMetaValue}</strong>
        </div>
      </div>
    </div>
  );
};

export const KneeboardSectionTitle: React.FC<{
  palette: KneeboardPalette;
  children: React.ReactNode;
  marginTop?: number;
}> = ({ palette, children, marginTop = 12 }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '7px',
      fontSize: '11px',
      fontWeight: 700,
      fontFamily: FONT_MONO,
      color: palette.accentText,
      textTransform: 'uppercase',
      letterSpacing: '0.07em',
      marginTop: `${marginTop}px`,
      marginBottom: '5px',
      flexShrink: 0,
    }}
  >
    <span
      style={{
        display: 'inline-block',
        width: '3.5px',
        height: '13px',
        borderRadius: '2px',
        backgroundColor: palette.accent,
        flexShrink: 0,
      }}
    />
    <span>{children}</span>
  </div>
);

export const KneeboardCallout: React.FC<{
  palette: KneeboardPalette;
  borderColor?: string;
  children: React.ReactNode;
  marginTop?: number;
  fontSize?: string;
  compact?: boolean;
}> = ({ palette, borderColor, children, marginTop = 12, fontSize = '10.5px', compact = false }) => (
  <div
    style={{
      backgroundColor: palette.panelBg,
      border: `1px solid ${palette.border}`,
      borderLeft: `4px solid ${borderColor || palette.accent}`,
      padding: compact ? '6px 10px' : '9px 13px',
      borderRadius: '6px',
      fontSize,
      lineHeight: 1.4,
      color: palette.calloutText,
      marginTop: `${marginTop}px`,
      flexShrink: 0,
    }}
  >
    {children}
  </div>
);

export const KneeboardFooter: React.FC<{
  palette: KneeboardPalette;
  identifier: string;
  pageNumber: number;
  totalPages: number;
  compact?: boolean;
}> = ({ palette, identifier, pageNumber, totalPages, compact = false }) => (
  <div
    style={{
      marginTop: 'auto',
      padding: compact ? '6px 18px' : '9px 22px',
      backgroundColor: palette.panelBg,
      borderTop: `2px solid ${palette.border}`,
      fontFamily: FONT_MONO,
      fontSize: compact ? '9.5px' : '10px',
      color: palette.footerText,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '12px',
      letterSpacing: '0.04em',
      flexShrink: 0,
    }}
  >
    <span style={{ fontWeight: 600 }}>GTFO KNEEBOARD &middot; {identifier}</span>
    <span style={{ fontSize: '9px', opacity: 0.85 }}>FLIGHT SIMULATION USE ONLY</span>
    <span style={{ fontWeight: 700, color: palette.accentText }}>
      PAGE {pageNumber} / {totalPages}
    </span>
  </div>
);

export const KneeboardInfoCell: React.FC<{
  palette: KneeboardPalette;
  label: string;
  value: React.ReactNode;
  valueColor?: string;
  mono?: boolean;
  colSpan?: number;
}> = ({ palette, label, value, valueColor, mono = false, colSpan }) => (
  <td
    colSpan={colSpan}
    style={{
      padding: '7px 10px',
      verticalAlign: 'top',
      borderBottom: `1px solid ${palette.divider}`,
    }}
  >
    <span
      style={{
        display: 'block',
        fontSize: '9px',
        fontWeight: 700,
        fontFamily: FONT_MONO,
        color: palette.textMuted,
        textTransform: 'uppercase',
        letterSpacing: '0.04em',
      }}
    >
      {label}
    </span>
    <div
      style={{
        fontSize: '12px',
        fontWeight: 700,
        color: valueColor || palette.textPrimary,
        marginTop: '2px',
        fontFamily: mono ? FONT_MONO : FONT_SANS,
      }}
    >
      {value}
    </div>
  </td>
);

export const tableStyle = (_palette: KneeboardPalette): React.CSSProperties => ({
  width: '100%',
  borderCollapse: 'collapse',
  margin: 0,
});

export const thStyle = (
  palette: KneeboardPalette,
  align: 'left' | 'center' | 'right' = 'left',
  width?: string
): React.CSSProperties => ({
  backgroundColor: palette.cardHeaderBg,
  color: palette.tableHeaderText,
  fontFamily: FONT_MONO,
  fontSize: '9.5px',
  fontWeight: 700,
  textTransform: 'uppercase',
  padding: '6px 7px',
  borderBottom: `1.5px solid ${palette.border}`,
  textAlign: align,
  letterSpacing: '0.04em',
  width,
});

export const tdStyle = (
  palette: KneeboardPalette,
  align: 'left' | 'center' | 'right' = 'left',
  padding = '5px 7px'
): React.CSSProperties => ({
  borderBottom: `1px solid ${palette.divider}`,
  padding,
  fontSize: '10.5px',
  color: palette.textBody,
  textAlign: align,
  verticalAlign: 'middle',
});
