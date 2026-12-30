import { KneeboardTheme } from '../../types/kneeboard';

/** Exact A4 portrait kneeboard logical layout dimensions (210:297 ratio matching mapScreenshot.ts). */
export const KNEEBOARD_PAGE_WIDTH = 960;
export const KNEEBOARD_PAGE_HEIGHT = 1358;

export interface KneeboardPalette {
  isDark: boolean;
  bg: string;
  panelBg: string;
  cardHeaderBg: string;
  zebraBg: string;
  tableHeaderBg: string;
  tableHeaderText: string;
  border: string;
  divider: string;
  textPrimary: string;
  textBody: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentBorder: string;
  calloutBg: string;
  calloutText: string;
  remarksBg: string;
  remarksBorder: string;
  remarksText: string;
  weatherBg: string;
  weatherBorder: string;
  metarBg: string;
  divertRowBg: string;
  targetRowBg: string;
  bypassRowBg: string;
  lantirnRowBg: string;
  accentBlue: string;
  accentIndigo: string;
  accentGreen: string;
  accentAmber: string;
  accentPurple: string;
  accentRed: string;
  accentTeal: string;
  footerText: string;
}

const LIGHT_PALETTE: KneeboardPalette = {
  isDark: false,
  bg: '#f8fafc',
  panelBg: '#ffffff',
  cardHeaderBg: '#f1f5f9',
  zebraBg: 'rgba(15, 23, 42, 0.035)',
  tableHeaderBg: '#f1f5f9',
  tableHeaderText: '#334155',
  border: '#cbd5e1',
  divider: '#e2e8f0',
  textPrimary: '#0f172a',
  textBody: '#1e293b',
  textMuted: '#475569',
  accent: '#f59e0b',
  accentText: '#b45309',
  accentBorder: '#f59e0b',
  calloutBg: '#ffffff',
  calloutText: '#334155',
  remarksBg: '#fffbeb',
  remarksBorder: '#fcd34d',
  remarksText: '#78350f',
  weatherBg: '#ffffff',
  weatherBorder: '#cbd5e1',
  metarBg: '#f8fafc',
  divertRowBg: 'rgba(245, 158, 11, 0.09)',
  targetRowBg: 'rgba(220, 38, 38, 0.06)',
  bypassRowBg: 'rgba(220, 38, 38, 0.07)',
  lantirnRowBg: 'rgba(126, 34, 206, 0.06)',
  accentBlue: '#0284c7',
  accentIndigo: '#4338ca',
  accentGreen: '#059669',
  accentAmber: '#b45309',
  accentPurple: '#7e22ce',
  accentRed: '#b91c1c',
  accentTeal: '#0d9488',
  footerText: '#475569',
};

const DARK_PALETTE: KneeboardPalette = {
  isDark: true,
  bg: '#0c0a09',
  panelBg: '#181614',
  cardHeaderBg: '#211e1b',
  zebraBg: 'rgba(255, 255, 255, 0.035)',
  tableHeaderBg: '#211e1b',
  tableHeaderText: '#fbbf24',
  border: '#3a3530',
  divider: '#2d2925',
  textPrimary: '#f5f5f4',
  textBody: '#e7e5e4',
  textMuted: '#a8a29e',
  accent: '#f59e0b',
  accentText: '#fbbf24',
  accentBorder: '#f59e0b',
  calloutBg: '#181614',
  calloutText: '#d6d3d1',
  remarksBg: '#211a0e',
  remarksBorder: '#78350f',
  remarksText: '#fde68a',
  weatherBg: '#181614',
  weatherBorder: '#3a3530',
  metarBg: '#110f0d',
  divertRowBg: 'rgba(245, 158, 11, 0.1)',
  targetRowBg: 'rgba(220, 38, 38, 0.11)',
  bypassRowBg: 'rgba(220, 38, 38, 0.12)',
  lantirnRowBg: 'rgba(126, 34, 206, 0.12)',
  accentBlue: '#38bdf8',
  accentIndigo: '#a5b4fc',
  accentGreen: '#34d399',
  accentAmber: '#fbbf24',
  accentPurple: '#d8b4fe',
  accentRed: '#fca5a5',
  accentTeal: '#5eead4',
  footerText: '#a8a29e',
};

export function getKneeboardPalette(theme: KneeboardTheme): KneeboardPalette {
  return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(245, 158, 11, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export const BADGE_COLORS = {
  vfr: '#0284c7',
  ifr: '#dc2626',
  catVfr: '#16a34a',
  catMvfr: '#0284c7',
  catIfr: '#dc2626',
  catLifr: '#9333ea',
  am: '#0284c7',
  fm: '#f59e0b',
  uhf: '#475569',
  vhf: '#059669',
  hf: '#64748b',
  mids: '#7e22ce',
  divert: '#d97706',
  seq1: '#0284c7',
  seq2: '#4338ca',
  seq3: '#0f766e',
  inStock: '#16a34a',
  unlimited: '#0284c7',
  outOfStock: '#dc2626',
  clean: '#64748b',
  ground: '#f59e0b',
  departure: '#0284c7',
  arrival: '#059669',
  purple: '#7c3aed',
} as const;

export const FONT_SANS = '"IBM Plex Sans", "Segoe UI", system-ui, -apple-system, sans-serif';
export const FONT_MONO = '"IBM Plex Mono", "Cascadia Mono", Consolas, ui-monospace, monospace';

export function formatNumber(val: number | string | null | undefined): string {
  if (val === null || val === undefined || val === '') return '';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export function formatHeading3(deg: number | null | undefined): string {
  const num = Number(deg ?? 0);
  const norm = ((Math.round(num) % 360) + 360) % 360;
  return `${String(norm).padStart(3, '0')}° MAG`;
}
