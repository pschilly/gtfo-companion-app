import { GradingBoardType, GradingPassChip } from '../../types';

export interface GradeChipStyle {
  bgClass: string;
  textClass: string;
  label: string;
}

export function getGradeChipStyle(
  gradeInput: string | null | undefined,
  scoreInput: number | null | undefined,
  board: GradingBoardType
): GradeChipStyle {
  const grade = (gradeInput || 'OK').trim();
  const rawGrade = grade.toUpperCase();
  const score = Number(scoreInput ?? 0);

  if (rawGrade.includes('WO') || rawGrade.includes('WAVE')) {
    return {
      bgClass: 'bg-red-700 text-white border-red-600',
      textClass: 'text-white',
      label: 'WO',
    };
  }
  if (rawGrade.includes('CUT')) {
    return {
      bgClass: 'bg-red-900 text-white border-red-800',
      textClass: 'text-white',
      label: 'CUT',
    };
  }
  if (
    rawGrade.includes('_OK_') ||
    rawGrade === '5' ||
    rawGrade === '5.0' ||
    score >= 4.75
  ) {
    return {
      bgClass: 'bg-emerald-600 text-white border-emerald-400 ring-2 ring-emerald-400/40',
      textClass: 'text-white',
      label: '_OK_',
    };
  }
  if (rawGrade === 'OK' || rawGrade === '4' || rawGrade === '4.0' || score >= 3.75) {
    return {
      bgClass: 'bg-green-600 text-white border-green-500',
      textClass: 'text-white',
      label: 'OK',
    };
  }
  if (
    rawGrade.includes('(OK)') ||
    rawGrade === '3' ||
    rawGrade === '3.0' ||
    score >= 2.75
  ) {
    return {
      bgClass: 'bg-yellow-500 text-stone-950 border-yellow-400 font-bold',
      textClass: 'text-stone-950',
      label: '(OK)',
    };
  }
  if (
    rawGrade.includes('(C)') ||
    rawGrade.includes('C') ||
    rawGrade === '2' ||
    rawGrade === '2.0' ||
    score >= 1.75
  ) {
    return {
      bgClass: 'bg-amber-700 text-white border-amber-600',
      textClass: 'text-white',
      label: '(C)',
    };
  }
  if (
    rawGrade === '---' ||
    rawGrade === '1' ||
    rawGrade === '1.0' ||
    rawGrade.includes('BOLTER') ||
    score >= 0.75
  ) {
    return {
      bgClass: 'bg-blue-700 text-white border-blue-500',
      textClass: 'text-white',
      label: board === 'lso' && rawGrade.includes('BOLTER') ? 'B' : '---',
    };
  }

  return {
    bgClass: 'bg-red-700 text-white border-red-600',
    textClass: 'text-white',
    label: 'WO',
  };
}

export function getScoreBadgeClass(score: number): string {
  if (score >= 4.0) {
    return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  }
  if (score >= 3.0) {
    return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  }
  if (score >= 2.0) {
    return 'bg-orange-500/15 text-orange-400 border-orange-500/30';
  }
  return 'bg-red-500/15 text-red-400 border-red-500/30';
}

export function getPassBadgeClass(gradeInput: string | null | undefined, scoreInput: number | null | undefined): string {
  const score = Number(scoreInput ?? 0);
  const upper = (gradeInput || '').toUpperCase();

  if (score >= 4.75 || upper.includes('_OK_') || upper === '5') {
    return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  }
  if (score >= 3.75 || upper === 'OK' || upper === '4') {
    return 'bg-green-500/15 text-green-400 border-green-500/30';
  }
  if (score >= 2.75 || upper.includes('(OK)') || upper === '3') {
    return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  }
  if (score >= 1.75 || upper.includes('C') || upper === '2') {
    return 'bg-orange-500/15 text-orange-400 border-orange-500/30';
  }
  if (score >= 0.75 || upper === '---' || upper === '1' || upper.includes('BOLTER')) {
    return 'bg-blue-500/15 text-blue-400 border-blue-500/30';
  }
  return 'bg-red-500/15 text-red-400 border-red-500/30';
}

export function buildPassChipTooltip(pass: GradingPassChip, board: GradingBoardType): string {
  const isValid = pass.is_valid ?? true;
  const metrics = pass.metrics || {};
  const sink =
    metrics.touchdown_sink_rate_fpm !== null && metrics.touchdown_sink_rate_fpm !== undefined
      ? `${Math.round(Number(metrics.touchdown_sink_rate_fpm))} fpm`
      : null;
  const dev =
    metrics.touchdown_centerline_dev_m !== null && metrics.touchdown_centerline_dev_m !== undefined
      ? `${Number(metrics.touchdown_centerline_dev_m).toFixed(1)}m`
      : null;
  const groove =
    board === 'lso' && metrics.groove_time_s !== null && metrics.groove_time_s !== undefined
      ? `${Number(metrics.groove_time_s).toFixed(1)}s groove`
      : null;

  const timeStr = pass.pass_timestamp ? formatCompactTimestamp(pass.pass_timestamp) : '';
  const circuitInfo =
    pass.total_circuits > 1 && pass.circuit_num
      ? ` | Pass #${pass.circuit_num} of ${pass.total_circuits}${pass.pass_type ? ` (${pass.pass_type})` : ''}`
      : '';
  const wireInfo = board === 'lso' && pass.wire ? ` | Wire #${pass.wire}` : '';
  const runwayInfo = board === 'rso' && pass.runway ? ` Rwy ${pass.runway}` : '';

  return [
    isValid ? '' : '[INVALIDATED — Excluded from stats] | ',
    `Pilot: ${pass.pilot_name || 'Pilot'}`,
    pass.aircraft_type ? ` | Airframe: ${pass.aircraft_type}` : '',
    pass.facility_name ? ` | ${pass.facility_name}${runwayInfo}` : '',
    wireInfo,
    circuitInfo,
    ` | Grade: ${pass.grade || 'OK'} (${Number(pass.score ?? 0).toFixed(2)} pts)`,
    groove ? ` | ${groove}` : '',
    sink ? ` | Sink: ${sink}` : '',
    dev ? ` | Dev: ${dev}` : '',
    timeStr ? ` | Time: ${timeStr}` : '',
    pass.details ? ` | Comment: ${pass.details}` : '',
  ].join('');
}

export function formatCompactTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return `${Math.max(1, diffSec)}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  if (diffMo < 12) return `${diffMo}mo ago`;
  return `${Math.floor(diffMo / 12)}y ago`;
}

export interface AircraftSvgMeta {
  path: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

export const AIRCRAFT_SVGS: Record<string, AircraftSvgMeta> = {
  'F-14': {
    path: 'M462.15,682.64c-.98,4.62-2.96,26.07-24.42,52.15l-116.09-141.53,92.99,120.07s12.87,13.86,11.88,25.09c-.99,11.22-18.82,30.69-18.82,30.69l-85.47-18.48-15.19-32.01s-10.56,16.5-10.56,22.77h-3.96s.33,13.86-1.97,21.46c0,0-5.61-13.53-5.94-21.78h-13.86s.08-2.72-.74-4.79c-.82-2.06-6.84-8.99-7.01-14.03l-12.93,37.85h-37.85l-12.93-37.85c-.17,5.04-6.19,11.96-7.01,14.03-.82,2.06-.74,4.79-.74,4.79h-13.86c-.33,8.25-5.94,21.78-5.94,21.78-2.31-7.59-1.97-21.46-1.97-21.46h-3.96c0-6.27-10.56-22.77-10.56-22.77l-15.19,32.01-85.47,18.48s-17.83-19.47-18.82-30.69c-.99-11.22,11.88-25.09,11.88-25.09l92.99-120.07-116.09,141.53C3.09,708.71,1.11,687.26.12,682.64c-.99-4.62,4.29-15.18,4.29-15.18l86.14-216.83s-.33-8.92,1.32-13.7c1.66-4.79,9.24-12.54,9.24-12.54l21.29-53.3,26.24-66.34s14.02-35.31,15.35-39.43c1.32-4.13,1.82-9.73,1.82-9.73v-11.22h28.6v11.22h4.62c-.67-27.95.05-61.61.05-61.61h-3.74v-7.92h1.21v5.23h2.53v-24.1h-3.24v-15.13h1.82v10.95h2.3s1-24.43.51-34.16c-.5-9.73-.82-20.62,0-24.09.82-3.46,3.96-4.95,3.96-4.95C209.85,46.35,231.14,0,231.14,0c0,0,21.29,46.35,26.74,99.82,0,0,3.13,1.49,3.96,4.95.82,3.46.5,14.35,0,24.09-.49,9.73.51,34.16.51,34.16h2.3v-10.95h1.82v15.13h-3.24v24.1h2.53v-5.23h1.21v7.92h-3.74s.72,33.66.05,61.61h4.62v-11.22h28.6v11.22s.49,5.6,1.82,9.73c1.32,4.12,15.35,39.43,15.35,39.43l26.24,66.34,21.29,53.3s7.59,7.75,9.24,12.54c1.65,4.78,1.32,13.7,1.32,13.7l86.14,216.83s5.28,10.56,4.29,15.18Z',
    w: 462.28,
    h: 769.11,
    cx: 231.14,
    cy: 384.55,
  },
  'F-16': {
    path: 'M270.51,28.71l1.34-28.71.89,28.8s19.66,30.01,28.63,103.53l1.7,27.91s5.82,10.92,7.52,25.48c1.7,14.56,6.55,58.97,9.95,73.77,3.4,14.8,5.34,26.93,6.79,31.06s22.57,65.27,22.57,92.45l184.42,140.01v-60.91s2.67-7.76,6.07-7.76,3.4,3.88,3.4,3.88v128.85l-2.91,2.91h-7.04v-10.43l-202.36,3.18,1.44,62.58,97.79,82.5v31.3l-10.92,15.53-88.08-5.82v-26.93h-1.46v15.29l-20.87.24v-59.94h-1.94s-2.43,18.2-4.61,31.55c-2.18,13.35-12.38,40.28-12.38,40.28,0,0-2.43,10.92-18.2,10.92s-18.2-8.25-18.2-8.25c0,0-9.71-19.41-13.83-41.98l-3.88-32.03h-3.88v58.97h-19.41v-14.56h-2.91v26.69l-85.66,6.31-13.35-16.02v-30.82l99.49-83.47v-63.09l-200.68-1.94v8.74H1.94l-1.94-2.43v-128.36s.24-3.64,2.67-3.64,5.82,6.07,5.82,8.49v60.66l184.66-142.2s2.67-33.73,12.38-55.81c9.71-22.08,16.99-62.61,20.14-84.44,3.15-21.84,5.28-68.42,13.83-80.32,0,0,5-90.84,31.01-132.01Z',
    w: 543.79,
    h: 780.22,
    cx: 271.89,
    cy: 390.11,
  },
  'F-18': {
    path: 'M577.16,463.27v111.28h-3.2v13.67l-224.29,12.22,22.25,55.42.88,11.78,72.43,77.67v44.07l-20.07,12.66-95.56-51.06-.15-17.02s-5.67,25.17-9.31,30.84h-24.44s-2.77-7.43-4.99-15.65v-.02c-.86-3.23-1.64-6.57-2.13-9.64-.49,3.06-1.27,6.4-2.13,9.62-2.22,8.24-5,15.69-5,15.69h-24.44c-3.63-5.67-9.31-30.84-9.31-30.84l-.14,17.02-95.56,51.06-20.08-12.66v-44.07l72.44-77.67.87-11.78,22.26-55.42-224.29-12.22v-13.67H0v-111.28h2.61v-7.12c5.39,5.52,6.55,18.47,6.55,18.47v25.02l2.98,2.83,73.31-41.89v9.82l121.75-66.11c3.92-125.02,60-207.05,60-207.05,0,0,1.74-41.89,1.74-101.68S288.58,0,288.58,0c0,0,19.63,35.78,19.63,95.56s1.75,101.68,1.75,101.68c0,0,56.07,82.03,60,207.05l121.74,66.11v-9.82l73.31,41.89,2.99-2.83v-25.02s1.16-12.95,6.54-18.47v7.12h2.62Z',
    w: 577.16,
    h: 802.04,
    cx: 288.58,
    cy: 401.02,
  },
  'A-10': {
    path: 'M535.95,212.12c-6.25-3.13-137.56-11.88-137.56-11.88,0,0-2.19-19.7-7.58-19.7s-6.46,18.81-6.46,18.81l-21.44-.28s.23-31.89-10.55-31.89-10.75,28.13-10.75,28.13l-46.69-1.87v-90.98s3.28-7.27,3.28-16.18-4.92-11.96-4.92-11.96c0,0,.82-52.29-18.23-68.7V0h-9.03v5.63c-19.05,16.41-18.23,68.7-18.23,68.7,0,0-4.92,3.05-4.92,11.96s3.28,16.18,3.28,16.18v90.98l-46.69,1.87s.03-28.13-10.75-28.13-10.55,31.89-10.55,31.89l-21.44.28s-1.07-18.81-6.46-18.81-7.58,19.7-7.58,19.7c0,0-131.3,8.75-137.56,11.88C-1.15,215.25.1,271.52.1,271.52l204.46,17.51c-5.32,14.54-4.53,50.18-4.53,69.4s12.66,38.77,25.17,38.77,9.38-12.82,18.45-12.82,10.16,32.2,10.16,32.2h-71.9c0-3.59-.94-6.41-3.6-6.41s-2.97,6.1-2.97,6.1l1.88,60.49h2.81l.94-17.19,5.94,17.35h71.44v-10.79h2.42c0,13.29,9.77,17.35,9.77,17.35,0,0,9.77-4.06,9.77-17.35h2.42v10.79h71.44l5.94-17.35.94,17.19h2.81l1.88-60.49s-.31-6.1-2.97-6.1-3.59,2.81-3.59,6.41h-71.91s1.09-32.2,10.16-32.2,5.94,12.82,18.45,12.82,25.17-19.54,25.17-38.77.78-54.87-4.53-69.4l204.46-17.51s1.25-56.27-5-59.4Z',
    w: 541.05,
    h: 483.48,
    cx: 270.52,
    cy: 241.74,
  },
  'AV-8B': {
    path: 'M250,50 L270,120 L380,240 L380,270 L270,250 L260,350 L310,400 L310,430 L250,410 L190,430 L190,400 L240,350 L230,250 L120,270 L120,240 L230,120 Z',
    w: 500,
    h: 500,
    cx: 250,
    cy: 250,
  },
  'T-45': {
    path: 'M250,40 L268,110 L390,270 L390,295 L268,260 L260,380 L310,430 L310,455 L250,435 L190,455 L190,430 L240,380 L232,260 L110,295 L110,270 L232,110 Z',
    w: 500,
    h: 500,
    cx: 250,
    cy: 250,
  },
  'C-130': {
    path: 'M573.64,170l-128.9-4.76s.41-21.16-2.21-34.17h17.49v-2.81h-18.14c-1.14-4.27-2.72-7.14-4.93-7.14s-3.85,2.88-4.99,7.14h-19.52v2.81h18.86c-2.54,12.59-2.13,32.66-2.13,32.66h-22.06s-.43-22.49-7.79-22.49-7.57,22.49-7.57,22.49h-19.68s-.41-20.07-2.9-32.66h18.4v-2.81h-19.03c-1.07-4.25-2.46-7.14-4.25-7.14s-3.33,2.9-4.53,7.14h-19.77v2.81h19.06c-2.73,12.04-3.63,30.71-3.63,30.71h-27.68c0-18.38-6.06-27.9-6.06-27.9v-63.15c0-11.46-4.33-22.71-12.98-45.42-8.65-22.71-18.1-25.3-18.1-25.3,0,0-9.44,2.6-18.1,25.3-8.65,22.71-12.98,33.96-12.98,45.42v63.15s-6.06,9.52-6.06,27.9h-27.68s-.9-18.67-3.63-30.71h18.98v-2.81h-19.7c-1.2-4.24-2.68-7.14-4.53-7.14s-3.18,2.88-4.25,7.14h-19.1v2.81h18.47c-2.49,12.59-2.9,32.66-2.9,32.66h-19.68s-.22-22.49-7.57-22.49-7.79,22.49-7.79,22.49h-22.06s.41-20.07-2.13-32.66h18.36v-2.81h-19.02c-1.14-4.25-2.75-7.14-4.99-7.14s-3.79,2.87-4.93,7.14h-18.65v2.81h18c-2.62,13.01-2.21,34.17-2.21,34.17l-128.9,4.76s-7.57,2.6-7.57,12.54,8,26.17,8,26.17l168.05,19.68s2.16,24.66,5.84,24.66,5.41-24.01,5.41-24.01c0,0,19.9,4.54,23.57,4.54s46.5-.22,46.5-.22v62.72s1.51,28.33,6.06,51.91c0,0-83.92,20.55-85.65,24.87-1.73,4.33,0,20.76,0,20.76l90.84,14.27s6.27-.22,7.79,3.03c1.51,3.24,6.34,17.95,14.2,17.95s12.69-14.71,14.2-17.95c1.51-3.24,7.79-3.03,7.79-3.03l90.84-14.27s1.73-16.44,0-20.76c-1.73-4.33-85.65-24.87-85.65-24.87,4.54-23.57,6.06-51.91,6.06-51.91v-62.72s42.82.22,46.5.22,23.57-4.54,23.57-4.54c0,0,1.73,24.01,5.41,24.01s5.84-24.66,5.84-24.66l168.05-19.68s8-16.22,8-26.17-7.57-12.54-7.57-12.54Z',
    w: 581.21,
    h: 428.88,
    cx: 290.6,
    cy: 214.44,
  },
  'F-4': {
    path: 'M493.08,565.87l-187.07-41.31,11.44,10.03v5.04h-16.2s-2.79,22.88-2.79,39.93-18.43,15.64-18.43,15.64c-9.21,21.5-12.57,46.33-12.57,46.33l85.15,85.59v29.59l-98.28-11.72v6.71h-2.35v7.83l3.89,4.17,1.28,4.15h-18.43l1.25-4.15,3.92-4.17v-7.83h-2.38v-6.71l-98.28,11.72v-29.59l85.15-85.59s-3.35-24.83-12.57-46.33c0,0-18.43,1.38-18.43-15.64s-2.79-39.93-2.79-39.93h-16.2v-5.04l11.47-10.03L2.79,565.87s-2.79-13.67-2.79-33.78,2.79-23.91,2.79-23.91l72.97-103.5v12.11l114.1-143.53s-3.35-55.82,0-61.43c3.35-5.58,24.01-22.88,24.01-22.88v-18.99h5.02S216.84,14.15,247.93,0c31.07,14.15,29.02,169.95,29.02,169.95h5.02v18.99s20.68,17.3,24.03,22.88c3.35,5.61,0,61.43,0,61.43l114.1,143.53v-12.11l72.97,103.5s2.79,3.81,2.79,23.91-2.79,33.78-2.79,33.78Z',
    w: 495.87,
    h: 767.84,
    cx: 247.93,
    cy: 383.92,
  },
  'F-5': {
    path: 'M340.51,428.25v112.31h-4.15v-19.81l-130.69,15.66c0,36.27-1.52,63.66-1.52,63.66l55.6,40.66v23.09l-61.51,5.59c-1.27,15.97-2.8,26.71-2.8,26.71v8.95c0,3.73-1.6,8.57-1.6,8.57h-1.44v1.49h-19.65v-1.33h-1.55v-.8l-.95-.1h0l-.95.11v.8h-1.55v1.33h-19.65v-1.49h-1.44s-1.6-4.85-1.6-8.57v-8.95s-1.52-10.73-2.8-26.71l-61.51-5.59v-23.08l55.59-40.66s-1.52-27.4-1.52-63.67l-130.69-15.66v19.82H0v-112.32h3.51s1.6,3.68,1.6,6.88v46.81l108.16-62.31s-3.04-40.1,17.09-71.89v-10.07l17.41-17.89v6.07h1.76v-128.29s-2.02-104.65,19.76-161.52l.95-35.88v-.15s0,.14,0,.14l.95,35.88c21.78,56.88,19.76,161.53,19.76,161.53v128.29h1.76v-6.08l17.42,17.9v10.07c20.13,31.79,17.09,71.89,17.09,71.89l108.16,62.31v-46.81c0-3.19,1.6-6.87,1.6-6.87h3.51Z',
    w: 340.51,
    h: 715.14,
    cx: 170.25,
    cy: 357.57,
  },
  'F-100': {
    path: 'M290.0 2.0L291.4 4.3L291.6 53.6L309.7 54.5L315.8 65.3L321.9 109.9L328.5 170.8L331.3 227.1L332.2 264.6L558.3 517.0L566.7 534.3L566.7 578.9L552.6 580.3L409.6 520.2L332.2 515.6L328.5 553.1L419.0 651.6L423.7 660.9L423.7 684.4L411.9 685.8L321.0 660.9L318.1 689.1L314.4 703.2L295.6 705.5L293.3 714.9L290.0 715.8L286.7 714.9L284.4 705.5L265.6 703.2L261.9 689.1L259.0 660.9L168.1 685.8L156.3 684.4L156.3 660.9L161.0 651.6L251.5 553.1L247.8 515.6L170.4 520.2L27.4 580.3L13.3 578.9L13.3 534.3L21.7 517.0L247.8 264.6L248.7 227.1L251.5 170.8L258.1 109.9L264.2 65.3L270.3 54.5L288.4 53.6L288.6 4.3Z',
    w: 580,
    h: 718,
    cx: 290,
    cy: 359,
  },
  'F-104': {
    path: 'M200.0 0.0L201.6 2.3L201.9 46.9L206.6 58.6L214.1 93.8L221.1 136.0L224.9 173.5L228.1 225.1L230.0 269.7L238.5 265.0L247.8 297.8L252.5 328.3L251.6 370.5L246.9 401.0L354.8 457.3L354.8 522.9L246.0 541.7L244.6 576.9L242.2 619.1L237.5 670.7L231.9 703.5L229.1 710.5L285.4 741.0L285.4 764.5L225.8 766.8L209.4 762.1L204.7 776.2L200.0 781.4L195.3 776.2L190.6 762.1L174.2 766.8L114.6 764.5L114.6 741.0L170.9 710.5L168.1 703.5L162.5 670.7L157.8 619.1L155.4 576.9L154.0 541.7L45.2 522.9L45.2 457.3L153.1 401.0L148.4 370.5L147.5 328.3L152.2 297.8L161.5 265.0L170.0 269.7L171.9 225.1L175.1 173.5L178.9 136.0L185.9 93.8L193.4 58.6L198.1 46.9L198.4 2.3ZM364.1 349.4C370.2 358.8 379.2 398.6 379.2 440.9L379.2 515.9C379.2 544.0 373.5 567.5 371.2 576.9L396.0 595.6L396.0 616.7L368.8 607.4L364.1 612.0L359.5 607.4L332.3 616.7L332.3 595.6L357.1 576.9C354.8 567.5 349.1 544.0 349.1 515.9L349.1 440.9C349.1 398.6 358.1 358.8 364.1 349.4ZM35.8 349.4C41.9 358.8 50.9 398.6 50.9 440.9L50.9 515.9C50.9 544.0 45.2 567.5 42.9 576.9L67.7 595.6L67.7 616.7L40.5 607.4L35.8 612.0L31.2 607.4L4.0 616.7L4.0 595.6L28.8 576.9C26.5 567.5 20.8 544.0 20.8 515.9L20.8 440.9C20.8 398.6 29.8 358.8 35.8 349.4Z',
    w: 400,
    h: 782,
    cx: 200,
    cy: 391,
  },
  PLANE: {
    path: 'M286.91,270.36h36.15l201.88-26.22v-55.75l-202.39-14.77h-35.64v-60.33c0-24.69-5.09-54.73-5.09-54.73,1.27,2.04,5.86,7.89,5.86,7.89,0-4.58,5.73-12.73,5.73-12.73,0,0-5.73-6.87-7.26-8.15-1.53-1.27-8.15,0-8.15,0l-2.29-11.71h48.62v-4.84h-50.15c-4.84-18.58-11.71-29.02-11.71-29.02,0,0-6.87,10.44-11.71,29.02h-50.15v4.84h48.62l-2.29,11.71s-6.62-1.27-8.15,0c-1.53,1.27-7.26,8.15-7.26,8.15,0,0,5.73,8.15,5.73,12.73,0,0,4.58-5.86,5.86-7.89,0,0-5.09,30.04-5.09,54.73v60.33h-35.64L0,188.39v55.75l201.88,26.22h36.15v31.57s9.16,88.59,11.97,109.98l-9.67,42.51-63.39,14.26v35.64l85.54,9.86,85.54-9.86v-35.64l-63.39-14.26-9.67-42.51c2.8-21.38,11.97-109.98,11.97-109.98v-31.57Z',
    w: 524.94,
    h: 514.18,
    cx: 262.47,
    cy: 257.09,
  },
};

export function getAircraftSvg(aircraftName?: string | null): AircraftSvgMeta {
  const raw = (aircraftName || '').trim();
  if (!raw) return AIRCRAFT_SVGS.PLANE;

  if (/F[/-]?16|VIPER|FALCON/i.test(raw)) return AIRCRAFT_SVGS['F-16'];
  if (/F[/-]?14|TOMCAT/i.test(raw)) return AIRCRAFT_SVGS['F-14'];
  if (/F[/-_]?A?[-_]?18|HORNET/i.test(raw)) return AIRCRAFT_SVGS['F-18'];
  if (/AV[-_]?8B|HARRIER/i.test(raw)) return AIRCRAFT_SVGS['AV-8B'];
  if (/T[-_]?45|GOSHAWK/i.test(raw)) return AIRCRAFT_SVGS['T-45'];
  if (/A[-_]?10|OA[-_]?10|WARTHOG|THUNDERBOLT|TANK\s*KILLER/i.test(raw)) return AIRCRAFT_SVGS['A-10'];
  if (/C[-_]?130|HERCULES|HERC/i.test(raw)) return AIRCRAFT_SVGS['C-130'];
  if (/F[-/_\s]?100|SUPER\s*SABRE|\bHUN\b/i.test(raw)) return AIRCRAFT_SVGS['F-100'];
  if (/F[-/_\s]?104|STARFIGHTER/i.test(raw)) return AIRCRAFT_SVGS['F-104'];
  if (/F[-_]?4|PHANTOM/i.test(raw)) return AIRCRAFT_SVGS['F-4'];
  if (/F[-_]?5|TIGER/i.test(raw)) return AIRCRAFT_SVGS['F-5'];

  return AIRCRAFT_SVGS.PLANE;
}
