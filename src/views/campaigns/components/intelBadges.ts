import {
  IntelAffiliation,
  IntelFreshnessTier,
  IntelObservationCategory,
  IntelObservationConfidence,
  IntelObservationStatus,
} from '../../../types';

export const INTEL_CATEGORY_OPTIONS: Array<{
  value: IntelObservationCategory;
  label: string;
  shortLabel: string;
}> = [
  { value: 'air', label: 'Fixed-Wing Air', shortLabel: 'Air' },
  { value: 'rotary', label: 'Rotary / Helo', shortLabel: 'Rotary' },
  { value: 'air_defense', label: 'Air Defense / IADS', shortLabel: 'IADS' },
  { value: 'ground', label: 'Ground Forces', shortLabel: 'Ground' },
  { value: 'naval', label: 'Naval', shortLabel: 'Naval' },
  { value: 'infrastructure', label: 'Infrastructure / C2', shortLabel: 'Infra' },
];

export const INTEL_STATUS_OPTIONS: Array<{
  value: IntelObservationStatus;
  label: string;
}> = [
  { value: 'observed', label: 'Observed' },
  { value: 'engaged', label: 'Engaged' },
  { value: 'damaged', label: 'Damaged' },
  { value: 'destroyed', label: 'Destroyed' },
  { value: 'relocated', label: 'Relocated' },
  { value: 'inactive', label: 'Inactive' },
];

export const INTEL_CONFIDENCE_OPTIONS: Array<{
  value: IntelObservationConfidence;
  label: string;
}> = [
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'probable', label: 'Probable' },
  { value: 'possible', label: 'Possible' },
  { value: 'unverified', label: 'Unverified' },
];

export const INTEL_AFFILIATION_OPTIONS: Array<{
  value: IntelAffiliation;
  label: string;
}> = [
  { value: 'hostile', label: 'Hostile (OPFOR)' },
  { value: 'friendly', label: 'Friendly (Asset / Loss)' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'unknown', label: 'Unknown' },
];

export function getObservationStatusBadgeClass(status: string): string {
  switch (status) {
    case 'destroyed':
      return 'bg-rose-500/20 border-rose-500/40 text-rose-200';
    case 'damaged':
      return 'bg-amber-500/20 border-amber-500/40 text-amber-200';
    case 'engaged':
      return 'bg-orange-500/15 border-orange-500/35 text-orange-200';
    case 'observed':
      return 'bg-sky-500/15 border-sky-500/35 text-sky-200';
    case 'relocated':
      return 'bg-violet-500/15 border-violet-500/35 text-violet-200';
    case 'inactive':
      return 'bg-stone-800 border-stone-700 text-stone-300';
    default:
      return 'bg-stone-800 border-stone-700 text-stone-300';
  }
}

export function getConfidenceBadgeClass(confidence: string): string {
  switch (confidence) {
    case 'confirmed':
      return 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300';
    case 'probable':
      return 'bg-sky-500/15 border-sky-500/30 text-sky-300';
    case 'possible':
      return 'bg-amber-500/15 border-amber-500/30 text-amber-300';
    default:
      return 'bg-stone-900 border-stone-700 text-stone-400';
  }
}

export function formatObservationQty(qty: number, qualifier?: string): string {
  if (qualifier === 'estimated') return `~${qty}×`;
  if (qualifier === 'at_least') return `${qty}+×`;
  return `${qty}×`;
}

export function getFreshnessFadeClass(tier?: IntelFreshnessTier): string {
  switch (tier) {
    case 'aging':
      return 'opacity-85';
    case 'stale':
      return 'opacity-65';
    case 'faded':
      return 'opacity-45';
    default:
      return 'opacity-100';
  }
}

export function getFreshnessBadgeMeta(
  tier?: IntelFreshnessTier,
  ageDays?: number
): { label: string; cls: string } | null {
  if (!tier || tier === 'permanent') return null;
  const ageSuffix = ageDays !== undefined ? ` • ${ageDays === 0 ? 'Today' : `${ageDays}d`}` : '';
  switch (tier) {
    case 'fresh':
      return {
        label: `Fresh${ageSuffix}`,
        cls: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
      };
    case 'aging':
      return {
        label: `Aging${ageSuffix}`,
        cls: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
      };
    case 'stale':
      return {
        label: `Stale${ageSuffix}`,
        cls: 'bg-orange-500/15 border-orange-500/30 text-orange-300',
      };
    case 'faded':
      return {
        label: `Faded${ageSuffix}`,
        cls: 'bg-stone-900 border-stone-700 text-stone-400',
      };
    default:
      return null;
  }
}
