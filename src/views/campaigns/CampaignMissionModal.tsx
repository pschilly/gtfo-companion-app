import React, { useEffect, useMemo, useState } from 'react';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';
import { createPortal } from 'react-dom';
import {
  AirplaneTakeoff,
  AirplaneTilt,
  ArrowDown,
  ArrowsDownUp,
  ArrowSquareOut,
  ArrowsClockwise,
  ArrowUp,
  Binoculars,
  CalendarBlank,
  CaretDown,
  CaretUp,
  Check,
  CheckCircle,
  Circle,
  CircleNotch,
  Clock,
  Coins,
  Crosshair,
  DiscordLogo,
  DotsSixVertical,
  FileText,
  GlobeHemisphereWest,
  Image as ImageIcon,
  Lock,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  Note,
  PencilSimple,
  Plus,
  Radio,
  ShieldChevron,
  Sword,
  Target,
  Trash,
  Users,
  VideoCamera,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../../context/AppContext';
import { AttendeeCallsignControl } from '../../components/AttendeeCallsignControl';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { ShareLinkButton } from '../../components/ShareLinkButton';
import { AugmenteeBadge, SortieAarWorkbench } from '../../components/SortieAarWorkbench';
import { STATIC_CONFIG } from '../../config/constants';
import {
  createMissionSortie,
  deleteMissionSortie,
  MissionAorInput,
  MissionFrequencyInput,
  publishCampaignMissionToDiscord,
  SortieMutationPayload,
  updateCampaignMission,
  updateMissionSortie,
} from '../../services/campaignCrudService';
import { createCampaignFlightPlanDraft } from '../../services/campaignMapService';
import { AorMapDrawModal, AorMapDrawResult } from './AorMapDrawModal';
import { htmlToSimpleMarkdown } from '../../utils/markdown';
import type { MainMapAorDrawRequest } from './map/CampaignMapTab';
import { compareFlightCallsigns } from '../../utils/sortieCallsigns';
import {
  CampaignItem,
  CampaignMissionAor,
  CampaignMissionItem,
  CampaignMissionSortieBrief,
  CampaignSortieAttendeeItem,
  EVENT_XP_REWARD_OPTIONS,
} from '../../types';
import {
  formatDateTimeShort,
  fromDatetimeLocalToIso,
  getMissionStatusBadgeClasses,
  renderResourceIcon,
  RESOURCE_STYLE_MAP,
  toDatetimeLocalValue,
} from './utils';

export type MissionModalSection =
  | 'overview'
  | 'objectives'
  | 'sorties'
  | 'aar'
  | 'comms_packages';

interface CampaignMissionModalProps {
  campaign: CampaignItem;
  mission: CampaignMissionItem;
  initialSection?: MissionModalSection;
  onClose: () => void;
  onOpenExternal: (url?: string | null, fallbackPath?: string) => void;
  onOpenOnMap?: (missionId: number) => void;
  onDrawAorOnMainMap?: (req: MainMapAorDrawRequest) => void;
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

const TACTICAL_PROSE_CLASSES =
  'max-w-none text-xs text-stone-300 leading-relaxed [&_h1]:font-display [&_h1]:text-lg [&_h1]:sm:text-xl [&_h1]:font-bold [&_h1]:text-stone-100 [&_h1]:tracking-tight [&_h1]:mt-4 [&_h1]:mb-2 [&_h1:first-child]:mt-0 [&_h1]:pb-1 [&_h1]:border-b [&_h1]:border-stone-800 [&_h2]:font-display [&_h2]:text-base [&_h2]:sm:text-lg [&_h2]:font-bold [&_h2]:text-amber-300 [&_h2]:tracking-tight [&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2:first-child]:mt-0 [&_h3]:font-display [&_h3]:text-sm [&_h3]:sm:text-base [&_h3]:font-bold [&_h3]:text-stone-100 [&_h3]:mt-3 [&_h3]:mb-1 [&_h3:first-child]:mt-0 [&_h4]:font-display [&_h4]:text-xs [&_h4]:sm:text-sm [&_h4]:font-semibold [&_h4]:uppercase [&_h4]:tracking-wider [&_h4]:text-stone-200 [&_h4]:mt-2.5 [&_h4]:mb-1 [&_h4:first-child]:mt-0 [&_p]:mb-1.5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:list-outside [&_ul]:pl-5 [&_ul]:my-1.5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:list-outside [&_ol]:pl-5 [&_ol]:my-1.5 [&_ol]:space-y-1 [&_li]:pl-0.5 [&_li>p]:mb-0 [&_strong]:text-amber-200 [&_u]:underline [&_u]:underline-offset-2 [&_del]:line-through [&_del]:text-stone-400 [&_blockquote]:border-l-2 [&_blockquote]:border-amber-500/50 [&_blockquote]:pl-3 [&_blockquote]:py-0.5 [&_blockquote]:my-2 [&_blockquote]:text-stone-400 [&_blockquote]:italic [&_hr]:my-3 [&_hr]:border-stone-800 [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:bg-stone-950 [&_code]:border [&_code]:border-stone-800 [&_code]:font-mono [&_code]:text-[11px] [&_code]:text-amber-300';

/**
 * Convert inline markdown (**bold**, *italic*, __underline__, ~~strike~~, `code`) only in text segments
 * outside of HTML tags so tag attributes and URLs are never corrupted.
 */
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

/**
 * Normalize raw HTML from TipTap/Markdown so any literal markdown syntax
 * (H1-H4 headings, bold/italic/code, bullet/numbered lists, blockquotes, HRs)
 * stored inside <p> tags or plain text renders as proper styled HTML.
 */
function normalizeTacticalHtml(html?: string | null): string {
  if (!html) return '';

  // 1. If the content has no HTML block tags at all, wrap lines into <p> tags first
  let out = /<(p|div|h[1-6]|ul|ol|li|blockquote|pre|table)\b/i.test(html)
    ? html
    : html
        .split(/\r?\n\s*\r?\n/)
        .map((block) => `<p>${block.trim().replace(/\r?\n/g, '<br />')}</p>`)
        .join('');

  // 2. Split <p> blocks that contain <br>-separated markdown block markers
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

  // 3. Promote literal markdown headings inside <p> (including bold-wrapped headings)
  out = out.replace(
    /<p[^>]*>\s*(?:<(?:strong|b)[^>]*>)?\s*(#{1,4})\s+([\s\S]*?)\s*(?:<\/(?:strong|b)>)?\s*<\/p>/gi,
    (_m, hashes: string, inner: string) => {
      const level = Math.min(4, Math.max(1, hashes.length));
      return `<h${level}>${inner.trim()}</h${level}>`;
    }
  );

  // 4. Promote horizontal rules
  out = out.replace(/<p[^>]*>\s*(?:---+|\*\*\*+|___+)\s*<\/p>/gi, '<hr />');

  // 5. Promote literal blockquotes (<p>&gt; ...</p>)
  out = out.replace(/<p[^>]*>\s*&gt;\s+([\s\S]*?)<\/p>/gi, '<blockquote><p>$1</p></blockquote>');

  // 6. Group consecutive literal bullet list paragraphs (<p>- item</p> or <p>* item</p>) into <ul>
  out = out.replace(
    /(?:<p[^>]*>\s*[-*•]\s+[\s\S]*?<\/p>\s*)+/gi,
    (block) => {
      const items = block.replace(/<p[^>]*>\s*[-*•]\s+([\s\S]*?)<\/p>/gi, '<li>$1</li>');
      return `<ul>${items}</ul>`;
    }
  );

  // 7. Group consecutive literal numbered list paragraphs (<p>1. item</p>) into <ol>
  out = out.replace(
    /(?:<p[^>]*>\s*\d+\.\s+[\s\S]*?<\/p>\s*)+/gi,
    (block) => {
      const items = block.replace(/<p[^>]*>\s*\d+\.\s+([\s\S]*?)<\/p>/gi, '<li>$1</li>');
      return `<ol>${items}</ol>`;
    }
  );

  // 8. Convert any remaining literal inline markdown (**bold**, *italic*, `code`)
  return renderInlineMarkdownInHtml(out);
}

function getPriorityBadge(priority?: string): { label: string; classes: string } {
  switch ((priority || 'low').toLowerCase()) {
    case 'high':
      return {
        label: 'High Priority',
        classes: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
      };
    case 'medium':
      return {
        label: 'Medium Priority',
        classes: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
    default:
      return {
        label: 'Standard',
        classes: 'bg-stone-800/80 text-stone-300 border-stone-700',
      };
  }
}

function getObjectiveStatusBadge(status: string, isCompleted: boolean): { label: string; classes: string } {
  if (isCompleted) {
    return {
      label: 'Completed',
      classes: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35',
    };
  }
  switch (status.toLowerCase()) {
    case 'active':
    case 'in_progress':
      return {
        label: 'Active',
        classes: 'bg-sky-500/20 text-sky-300 border-sky-500/35',
      };
    case 'failed':
      return {
        label: 'Failed',
        classes: 'bg-rose-500/20 text-rose-300 border-rose-500/35',
      };
    default:
      return {
        label: 'Pending',
        classes: 'bg-stone-800 text-stone-400 border-stone-700',
      };
  }
}

function formatAorSummary(aor?: CampaignMissionAor | null): string | null {
  if (!aor || !aor.type) return null;
  const type = aor.type.toLowerCase();
  const labelPrefix = aor.label ? `${aor.label}: ` : '';
  if (type === 'circle') {
    const r = aor.radius_nm ?? 10;
    return `${labelPrefix}Radial Orbit (${r} NM)`;
  }
  if (type === 'box') {
    return `${labelPrefix}Bounding Box`;
  }
  return `${labelPrefix}Polygon Boundary`;
}

function getRoleBadgeClass(role: string): string {
  switch (role.toLowerCase()) {
    case 'game_master':
    case 'gm':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/35';
    case 'jtac':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35';
    case 'atc':
      return 'bg-cyan-500/20 text-cyan-300 border-cyan-500/35';
    case 'gci':
      return 'bg-indigo-500/20 text-indigo-300 border-indigo-500/35';
    case 'crew':
      return 'bg-purple-500/20 text-purple-300 border-purple-500/35';
    default:
      return 'bg-sky-500/20 text-sky-300 border-sky-500/35';
  }
}

function groupAttendeeRoster(
  attendees: CampaignSortieAttendeeItem[],
  callsignOverrides: Record<number, string> = {}
) {
  const bluforBySquadron: Record<string, CampaignSortieAttendeeItem[]> = {};
  const opfor: CampaignSortieAttendeeItem[] = [];

  for (const att of attendees) {
    if (att.isOpfor) {
      opfor.push(att);
      continue;
    }
    const key = att.isSupport
      ? 'Command & Support Staff'
      : att.squadronName || 'Independent / Unassigned';
    if (!bluforBySquadron[key]) {
      bluforBySquadron[key] = [];
    }
    bluforBySquadron[key].push(att);
  }

  const sortRosterList = (list: CampaignSortieAttendeeItem[]) =>
    list.sort((a, b) =>
      compareFlightCallsigns(
        callsignOverrides[a.id] ?? a.flightCallsign,
        callsignOverrides[b.id] ?? b.flightCallsign,
        a.role,
        b.role,
        a.callsign,
        b.callsign
      )
    );

  Object.values(bluforBySquadron).forEach(sortRosterList);
  sortRosterList(opfor);

  return { bluforBySquadron, opfor };
}

export const CampaignMissionModal: React.FC<CampaignMissionModalProps> = ({
  campaign,
  mission,
  initialSection = 'overview',
  onClose,
  onOpenExternal,
  onOpenOnMap,
  onDrawAorOnMainMap,
}) => {
  const {
    userSession,
    settings,
    permissions,
    squadronsList,
    openSortieInCalendar,
    openFlightPlanOnMap,
    setSelectedFlightPlanId,
    setActiveTab,
    upcomingCalendarEvents,
    refreshCampaigns,
    syncCalendarEvents,
    devPermissionOverrides,
    addLog,
    addNotification,
  } = useApp();
  const [activeSection, setActiveSection] = useState<MissionModalSection>(initialSection);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);
  const [callsignOverrides, setCallsignOverrides] = useState<Record<number, string>>({});

  // Bumped to request the shared FloatingModalWindow chrome dock itself (e.g. "Open on Map")
  const [minimizeSignal, setMinimizeSignal] = useState(0);

  // Inline Markdown Editing State (Council & Super Admin)
  const [inlineEditKey, setInlineEditKey] = useState<
    null | 'description' | keyof NonNullable<CampaignMissionItem['smeac']>
  >(null);
  const [inlineDraft, setInlineDraft] = useState('');
  const [isSavingInline, setIsSavingInline] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Inline Objectives editing state
  const [isEditingObjectives, setIsEditingObjectives] = useState(false);
  const [draggingDraftObjIdx, setDraggingDraftObjIdx] = useState<number | null>(null);
  const [dragOverDraftObjIdx, setDragOverDraftObjIdx] = useState<number | null>(null);
  const [objectivesDraft, setObjectivesDraft] = useState<
    Array<{
      title: string;
      points: string;
      priority: 'low' | 'medium' | 'high';
      resource_type: string;
      status: string;
      mgrs?: string | null;
      aor?: CampaignMissionItem['objectives'][number]['aor'];
      squadron_ids: number[];
    }>
  >([]);

  const moveObjectiveDraft = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= objectivesDraft.length || fromIdx === toIdx) return;
    setObjectivesDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  // Inline Frequencies editing state
  const [isEditingFreqs, setIsEditingFreqs] = useState(false);
  const [freqsDraft, setFreqsDraft] = useState<MissionFrequencyInput[]>([]);

  // Inline Sortie schedule / edit state
  const [sortieEditorOpen, setSortieEditorOpen] = useState(false);
  const [editingSortieId, setEditingSortieId] = useState<number | null>(null);
  const [aorDrawTarget, setAorDrawTarget] = useState<
    | { kind: 'mission' }
    | { kind: 'objective_direct'; index: number }
    | { kind: 'objective_draft'; index: number }
    | null
  >(null);

  const toAorInput = (aor?: CampaignMissionAor | null): MissionAorInput | null => {
    if (!aor || (aor.type !== 'circle' && aor.type !== 'box' && aor.type !== 'polygon')) {
      return null;
    }
    return {
      ...aor,
      type: aor.type as 'circle' | 'box' | 'polygon',
      coordinates: Array.isArray(aor.coordinates)
        ? (aor.coordinates as Array<[number, number]>)
        : undefined,
    };
  };

  const handleApplyDrawnAor = async (result: AorMapDrawResult) => {
    if (!aorDrawTarget) return;
    if (aorDrawTarget.kind === 'objective_draft') {
      const idx = aorDrawTarget.index;
      setObjectivesDraft((prev) =>
        prev.map((o, i) =>
          i === idx
            ? {
                ...o,
                aor: result.aor,
                mgrs: o.mgrs?.trim() ? o.mgrs : result.centerMgrs !== '---' ? result.centerMgrs : o.mgrs,
              }
            : o
        )
      );
      return;
    }

    setIsSavingInline(true);
    setInlineError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      if (aorDrawTarget.kind === 'mission') {
        await updateCampaignMission(
          baseUrl,
          campaign.id,
          mission.id,
          {
            aor: result.aor,
            ...(mission.lat == null && mission.lng == null
              ? { lat: result.centerLat, lng: result.centerLng }
              : {}),
          },
          userSession?.accessToken
        );
      } else {
        const targetIdx = aorDrawTarget.index;
        const nextObjectives = (mission.objectives || []).map((obj, idx) => ({
          objective: obj.objective || obj.name || '',
          name: obj.name || obj.objective || '',
          title: obj.name || obj.objective || '',
          points: Math.max(0, Number(obj.points) || 0),
          priority: (obj.priority === 'high' || obj.priority === 'low' ? obj.priority : 'medium') as
            | 'low'
            | 'medium'
            | 'high',
          resource_type: obj.resourceType || 'command_points',
          status: obj.isCompleted ? 'completed' : obj.status || 'pending',
          completed: Boolean(obj.isCompleted || obj.status === 'completed'),
          mgrs:
            idx === targetIdx
              ? obj.mgrs?.trim() || (result.centerMgrs !== '---' ? result.centerMgrs : null)
              : obj.mgrs || null,
          aor: idx === targetIdx ? result.aor : toAorInput(obj.aor),
          squadron_ids: (obj.squadrons || []).map((sq) => sq.id),
        }));

        await updateCampaignMission(
          baseUrl,
          campaign.id,
          mission.id,
          { objectives: nextObjectives },
          userSession?.accessToken
        );
      }
      await refreshCampaigns();
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Unable to save AOR.');
    } finally {
      setIsSavingInline(false);
    }
  };
  const [sortieForm, setSortieForm] = useState({
    name: '',
    scheduled_at: '',
    signup_cutoff_at: '',
    allow_opfor: false,
    opfor_slots: '',
    game_master_slots: '0',
    jtac_slots: '0',
    atc_slots: '0',
    gci_slots: '0',
    xp_reward: '500',
    notes: '',
  });
  const [isSavingSortie, setIsSavingSortie] = useState(false);
  const [sortieFormError, setSortieFormError] = useState<string | null>(null);

  // Sorties listing toolbar state (search / sort / filter / collapse)
  const [sortieSearchQuery, setSortieSearchQuery] = useState('');
  const [sortieSortOrder, setSortieSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [sortieFilter, setSortieFilter] = useState<'all' | 'concluded' | 'aar' | 'open'>('all');
  const [collapsedSortieIds, setCollapsedSortieIds] = useState<Record<number, boolean>>({});
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);

  // Objective completion toggle / mission status / sortie completion / flight plan state
  const [togglingObjectiveIdx, setTogglingObjectiveIdx] = useState<number | null>(null);
  const [isUpdatingMissionStatus, setIsUpdatingMissionStatus] = useState(false);
  const [sortieCompletionOpenId, setSortieCompletionOpenId] = useState<number | null>(null);
  const [planningSortieId, setPlanningSortieId] = useState<number | null>(null);

  const openEditObjectives = () => {
    setInlineError(null);
    setObjectivesDraft(
      (mission.objectives || []).map((obj) => ({
        title: obj.name || obj.objective || '',
        points: String(obj.points ?? 0),
        priority: obj.priority === 'high' || obj.priority === 'low' ? obj.priority : 'medium',
        resource_type: obj.resourceType || 'command_points',
        status: obj.isCompleted ? 'completed' : obj.status || 'pending',
        mgrs: obj.mgrs || null,
        aor: obj.aor || null,
        squadron_ids: (obj.squadrons || []).map((sq) => sq.id),
      }))
    );
    setIsEditingObjectives(true);
  };

  const handleSaveObjectives = async () => {
    setIsSavingInline(true);
    setInlineError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await updateCampaignMission(
        baseUrl,
        campaign.id,
        mission.id,
        {
          objectives: objectivesDraft
            .map((o) => ({
              objective: o.title.trim(),
              name: o.title.trim(),
              title: o.title.trim(),
              points: Math.max(0, Number(o.points) || 0),
              priority: o.priority,
              resource_type: o.resource_type || 'command_points',
              status: o.status || 'pending',
              completed: o.status === 'completed',
              mgrs: o.mgrs || null,
              aor: o.aor && (o.aor.type === 'circle' || o.aor.type === 'box' || o.aor.type === 'polygon')
                ? {
                    ...o.aor,
                    type: o.aor.type as 'circle' | 'box' | 'polygon',
                    coordinates: Array.isArray(o.aor.coordinates)
                      ? (o.aor.coordinates as Array<[number, number]>)
                      : undefined,
                  }
                : null,
              squadron_ids: o.squadron_ids || [],
            }))
            .filter((o) => o.title.length > 0),
        },
        userSession?.accessToken
      );
      setIsEditingObjectives(false);
      await refreshCampaigns();
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Unable to save objectives.');
    } finally {
      setIsSavingInline(false);
    }
  };

  const openEditFreqs = () => {
    setInlineError(null);
    setFreqsDraft(
      (mission.frequencies || []).map((f) => ({
        name: f.name || '',
        frequency: f.frequency || '',
        modulation: f.modulation || 'AM',
        band: f.band || 'UHF',
        notes: f.notes || '',
      }))
    );
    setIsEditingFreqs(true);
  };

  const handleSaveFreqs = async () => {
    setIsSavingInline(true);
    setInlineError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await updateCampaignMission(
        baseUrl,
        campaign.id,
        mission.id,
        {
          frequencies: freqsDraft
            .map((f) => ({
              name: f.name.trim(),
              frequency: f.frequency.trim(),
              modulation: f.modulation || 'AM',
              band: f.band || 'UHF',
              notes: f.notes?.trim() || null,
            }))
            .filter((f) => f.name.length > 0 && f.frequency.length > 0),
        },
        userSession?.accessToken
      );
      setIsEditingFreqs(false);
      await refreshCampaigns();
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Unable to save frequencies.');
    } finally {
      setIsSavingInline(false);
    }
  };

  const openNewSortieForm = () => {
    setEditingSortieId(null);
    setSortieFormError(null);
    setSortieForm({
      name: `Sortie ${sorties.length + 1}`,
      scheduled_at: '',
      signup_cutoff_at: '',
      allow_opfor: false,
      opfor_slots: '',
      game_master_slots: '0',
      jtac_slots: '0',
      atc_slots: '0',
      gci_slots: '0',
      xp_reward: '500',
      notes: '',
    });
    setSortieEditorOpen(true);
  };

  const openEditSortieForm = (s: CampaignMissionItem['sorties'][number]) => {
    setEditingSortieId(s.id);
    setSortieFormError(null);
    setSortieForm({
      name: s.name || '',
      scheduled_at: toDatetimeLocalValue(s.scheduledAt),
      signup_cutoff_at: toDatetimeLocalValue(s.signupCutoffAt),
      allow_opfor: Boolean(s.allowOpfor),
      opfor_slots: s.opforSlots !== null && s.opforSlots !== undefined ? String(s.opforSlots) : '',
      game_master_slots: String(s.gameMasterSlots ?? 0),
      jtac_slots: String(s.jtacSlots ?? 0),
      atc_slots: String(s.atcSlots ?? 0),
      gci_slots: String(s.gciSlots ?? 0),
      xp_reward: String(s.xpReward ?? 500),
      notes: s.notes || '',
    });
    setSortieEditorOpen(true);
  };

  const closeSortieEditor = () => {
    if (isSavingSortie) return;
    setSortieEditorOpen(false);
    setEditingSortieId(null);
    setSortieFormError(null);
  };

  const handleSaveSortie = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSortie(true);
    setSortieFormError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const isEditing = editingSortieId !== null;
    const sortieName = sortieForm.name.trim() || 'Sortie';
    const payload: SortieMutationPayload = {
      name: sortieForm.name.trim() || undefined,
      scheduled_at: fromDatetimeLocalToIso(sortieForm.scheduled_at),
      signup_cutoff_at: fromDatetimeLocalToIso(sortieForm.signup_cutoff_at),
      allow_opfor: sortieForm.allow_opfor,
      opfor_slots:
        sortieForm.allow_opfor && sortieForm.opfor_slots.trim() !== ''
          ? Number(sortieForm.opfor_slots)
          : null,
      game_master_slots: Math.max(0, Number(sortieForm.game_master_slots) || 0),
      jtac_slots: Math.max(0, Number(sortieForm.jtac_slots) || 0),
      atc_slots: Math.max(0, Number(sortieForm.atc_slots) || 0),
      gci_slots: Math.max(0, Number(sortieForm.gci_slots) || 0),
      xp_reward: Number(sortieForm.xp_reward ?? 500),
      check_in_enabled: true,
      notes: sortieForm.notes.trim() || null,
    };
    try {
      let discordSynced = false;
      if (editingSortieId !== null) {
        await updateMissionSortie(
          baseUrl,
          campaign.id,
          mission.id,
          editingSortieId,
          payload,
          userSession?.accessToken
        );
      } else {
        const res = await createMissionSortie(
          baseUrl,
          campaign.id,
          mission.id,
          payload,
          userSession?.accessToken
        );
        discordSynced = Boolean(res.discord_synced);
      }
      setSortieEditorOpen(false);
      setEditingSortieId(null);
      await Promise.all([refreshCampaigns(), syncCalendarEvents()]);

      const title = isEditing ? 'Sortie Updated' : 'Sortie Scheduled';
      const noticeMessage = isEditing
        ? `Saved changes to "${sortieName}".`
        : discordSynced
          ? `"${sortieName}" has been scheduled and queued for Discord notice.`
          : `"${sortieName}" has been scheduled. Publish this mission to Discord to post its sortie notice.`;
      addLog('success', 'PORTAL', `${title}: ${sortieName} (${mission.name})`);
      addNotification({
        title,
        message: noticeMessage,
        category: 'flight_plan',
        fingerprint: `sortie:${isEditing ? 'updated' : 'created'}:${mission.id}:${sortieName}:${Date.now()}`,
      });
      setDiscordStatusNotice({ level: 'success', message: noticeMessage });
      window.setTimeout(() => setDiscordStatusNotice(null), 4500);
    } catch (err) {
      setSortieFormError(err instanceof Error ? err.message : 'Unable to save sortie.');
    } finally {
      setIsSavingSortie(false);
    }
  };

  const handleDeleteSortie = async (sortieId: number, sortieName: string) => {
    if (!window.confirm(`Delete sortie "${sortieName}"?`)) return;
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await deleteMissionSortie(baseUrl, campaign.id, mission.id, sortieId, userSession?.accessToken);
      await Promise.all([refreshCampaigns(), syncCalendarEvents()]);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Unable to delete sortie.');
    }
  };

  const handleToggleObjectiveComplete = async (idx: number) => {
    const objectives = mission.objectives || [];
    const target = objectives[idx];
    if (!target) return;
    const nextStatus = target.isCompleted ? 'pending' : 'completed';
    setTogglingObjectiveIdx(idx);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await updateCampaignMission(
        baseUrl,
        campaign.id,
        mission.id,
        {
          objectives: objectives.map((o, i) => {
            const status =
              i === idx ? nextStatus : o.isCompleted ? 'completed' : o.status || 'pending';
            const title = o.name || o.objective || '';
            return {
              objective: title,
              name: title,
              title,
              points: Math.max(0, Number(o.points ?? 0) || 0),
              priority: o.priority === 'high' || o.priority === 'low' ? o.priority : 'medium',
              resource_type: o.resourceType || 'command_points',
              status,
              completed: status === 'completed',
              mgrs: o.mgrs || null,
              aor:
                o.aor && (o.aor.type === 'circle' || o.aor.type === 'box' || o.aor.type === 'polygon')
                  ? {
                      ...o.aor,
                      type: o.aor.type as 'circle' | 'box' | 'polygon',
                      coordinates: Array.isArray(o.aor.coordinates)
                        ? (o.aor.coordinates as Array<[number, number]>)
                        : undefined,
                    }
                  : null,
              squadron_ids: (o.squadrons || []).map((sq) => sq.id),
            };
          }),
        },
        userSession?.accessToken
      );
      await refreshCampaigns();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Unable to update objective status.');
    } finally {
      setTogglingObjectiveIdx(null);
    }
  };

  const handleToggleMissionComplete = async () => {
    const isCompleted = mission.status === 'completed';
    if (!isCompleted) {
      setConfirmCompleteOpen(true);
      return;
    }
    await executeMissionStatusUpdate('active');
  };

  const executeMissionStatusUpdate = async (targetStatus: 'active' | 'completed') => {
    setConfirmCompleteOpen(false);
    setIsUpdatingMissionStatus(true);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      await updateCampaignMission(
        baseUrl,
        campaign.id,
        mission.id,
        { status: targetStatus },
        userSession?.accessToken
      );
      await refreshCampaigns();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Unable to update mission status.');
    } finally {
      setIsUpdatingMissionStatus(false);
    }
  };

  const handlePlanForSortie = async (sortie: CampaignMissionSortieBrief) => {
    setPlanningSortieId(sortie.id);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const res = await createCampaignFlightPlanDraft(
        baseUrl,
        campaign.id,
        {
          name: `Sortie ${sortie.sortieNumber} — ${sortie.name}`.trim(),
          sortie_id: sortie.id,
          mission_id: mission.id,
          route_points: [],
        },
        {
          discordId: userSession?.id ? String(userSession.id) : null,
          token: userSession?.accessToken,
        }
      );
      openFlightPlanOnMap(campaign.id, res.plan.id);
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : 'Unable to create a flight plan linked to this sortie.'
      );
    } finally {
      setPlanningSortieId(null);
    }
  };

  const canInlineEditMission = Boolean(
    import.meta.env.DEV && devPermissionOverrides.enabled
      ? permissions.crud.missions?.can_update
      : permissions.crud.missions
        ? permissions.crud.missions.can_update
        : permissions.is_super_admin || permissions.is_council
  );

  const canPlanFlightPlans = Boolean(permissions.crud.flight_plans?.can_create);

  const startInlineEdit = (
    key: 'description' | keyof NonNullable<CampaignMissionItem['smeac']>,
    currentHtml?: string | null
  ) => {
    setInlineError(null);
    setInlineEditKey(key);
    setInlineDraft(htmlToSimpleMarkdown(currentHtml));
  };

  const handleSaveInlineBlock = async () => {
    if (!inlineEditKey) return;
    setIsSavingInline(true);
    setInlineError(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const payload =
        inlineEditKey === 'description'
          ? { description: inlineDraft.trim() || null }
          : { smeac: { [inlineEditKey]: inlineDraft.trim() || null } };
      await updateCampaignMission(
        baseUrl,
        campaign.id,
        mission.id,
        payload,
        userSession?.accessToken
      );
      setInlineEditKey(null);
      await refreshCampaigns();
    } catch (err) {
      setInlineError(err instanceof Error ? err.message : 'Unable to save section.');
    } finally {
      setIsSavingInline(false);
    }
  };

  useEffect(() => {
    setActiveSection(initialSection);
    setCallsignOverrides({});
    setSortieEditorOpen(false);
    setEditingSortieId(null);
    setSortieFormError(null);
  }, [initialSection, mission.id]);

  const [isPublishingDiscord, setIsPublishingDiscord] = useState(false);
  const [discordStatusNotice, setDiscordStatusNotice] = useState<{
    level: 'success' | 'error';
    message: string;
  } | null>(null);

  const handlePublishMissionDiscord = async () => {
    setIsPublishingDiscord(true);
    setDiscordStatusNotice(null);
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const res = await publishCampaignMissionToDiscord(
        baseUrl,
        campaign.id,
        mission.id,
        userSession?.accessToken
      );
      await refreshCampaigns();
      const title = res.action === 'synced' ? 'Discord Thread Synced' : 'Published to Discord';
      const msg = res.message || `${mission.name} has been synced to Discord.`;
      addLog('success', 'PORTAL', `${title}: ${mission.name}`);
      addNotification({
        title,
        message: msg,
        category: 'flight_plan',
        fingerprint: `mission:discord:${mission.id}:${Date.now()}`,
      });
      setDiscordStatusNotice({ level: 'success', message: msg });
      window.setTimeout(() => setDiscordStatusNotice(null), 4500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to publish mission to Discord.';
      addLog('error', 'PORTAL', `Discord publish failed for "${mission.name}": ${msg}`);
      setDiscordStatusNotice({ level: 'error', message: msg });
    } finally {
      setIsPublishingDiscord(false);
    }
  };

  const handleAttendeeCallsignSaved = async (attendeeId: number, newCallsign: string) => {
    setCallsignOverrides((prev) => ({
      ...prev,
      [attendeeId]: newCallsign,
    }));
    await Promise.all([refreshCampaigns(), syncCalendarEvents()]);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else if (sortieEditorOpen) {
          if (!isSavingSortie) {
            setSortieEditorOpen(false);
            setEditingSortieId(null);
            setSortieFormError(null);
          }
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSavingSortie, lightboxImage, onClose, sortieEditorOpen]);

  const sorties = mission.sorties || [];
  const sortiesWithAar = useMemo(() => sorties.filter((s) => s.hasAar), [sorties]);

  // Search / filter / sort pipeline for the sorties listing toolbar
  const visibleSorties = useMemo(() => {
    const query = sortieSearchQuery.trim().toLowerCase();
    let list = sorties;
    if (sortieFilter === 'concluded') {
      list = list.filter((s) => s.isConcluded);
    } else if (sortieFilter === 'aar') {
      list = list.filter((s) => s.hasAar);
    } else if (sortieFilter === 'open') {
      list = list.filter((s) => !s.isConcluded);
    }
    if (query) {
      list = list.filter((s) => {
        const isoDate = s.scheduledAt ? s.scheduledAt.slice(0, 10) : '';
        let localeDate = '';
        if (s.scheduledAt) {
          const parsed = new Date(s.scheduledAt);
          localeDate = Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleDateString();
        }
        return (
          (s.name || '').toLowerCase().includes(query) ||
          `sortie ${s.sortieNumber}`.includes(query) ||
          isoDate.includes(query) ||
          localeDate.includes(query)
        );
      });
    }
    return [...list].sort((a, b) => {
      const aTime = a.scheduledAt ? new Date(a.scheduledAt).getTime() : NaN;
      const bTime = b.scheduledAt ? new Date(b.scheduledAt).getTime() : NaN;
      const aHasDate = !Number.isNaN(aTime);
      const bHasDate = !Number.isNaN(bTime);
      if (aHasDate && bHasDate) {
        return sortieSortOrder === 'newest' ? bTime - aTime : aTime - bTime;
      }
      if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
      return a.sortieNumber - b.sortieNumber;
    });
  }, [sorties, sortieSearchQuery, sortieSortOrder, sortieFilter]);
  const linkedIntels = useMemo(
    () => (campaign.intelReports || []).filter((r) => r.missionId === mission.id),
    [campaign.intelReports, mission.id]
  );

  const smeacCount = useMemo(() => {
    if (!mission.smeac) return 0;
    return SMEAC_SECTIONS.filter((sec) => Boolean(mission.smeac?.[sec.key])).length;
  }, [mission.smeac]);

  const isUserAttendingAny = useMemo(() => {
    if (!userSession?.id) return false;
    return sorties.some((s) =>
      s.attendees.some((a) => a.discordId && String(a.discordId) === String(userSession.id))
    );
  }, [sorties, userSession?.id]);

  const sidebarItems: Array<{
    id: MissionModalSection;
    label: string;
    icon: React.ReactNode;
    badge?: string | number;
  }> = [
    {
      id: 'overview',
      label: 'Overview & SMEAC',
      icon: <FileText className="w-4 h-4 shrink-0" />,
      badge: smeacCount > 0 ? `${smeacCount}/5` : undefined,
    },
    {
      id: 'objectives',
      label: 'Objectives & Rewards',
      icon: <Target className="w-4 h-4 shrink-0" />,
      badge:
        mission.objectivesCount > 0
          ? `${mission.completedObjectivesCount}/${mission.objectivesCount}`
          : mission.rewardsBreakdown.length || undefined,
    },
    {
      id: 'sorties',
      label: 'Sorties & Roster',
      icon: <Users className="w-4 h-4 shrink-0" />,
      badge: sorties.length,
    },
    {
      id: 'aar',
      label: 'After Action Reports',
      icon: <Sword className="w-4 h-4 shrink-0" />,
      badge: sortiesWithAar.length > 0 ? sortiesWithAar.length : undefined,
    },
    {
      id: 'comms_packages',
      label: 'Comms, Flights & Intel',
      icon: <Radio className="w-4 h-4 shrink-0" />,
      badge:
        mission.frequencies.length +
        mission.flightPlans.length +
        mission.flights.length +
        linkedIntels.length,
    },
  ];

  const handleOpenFlightPlanInAtc = (planId: number | string) => {
    setSelectedFlightPlanId(planId);
    setActiveTab('atc');
    onClose();
  };

  return createPortal(
    <>
      <FloatingModalWindow
        isOpen
        onClose={onClose}
        title={mission.name}
        subtitle={
          <>
            <span className="text-amber-300 font-semibold">{campaign.name}</span>
            {campaign.theatre && <> • {campaign.theatre}</>}
            {mission.planningUserName && (
              <> • Planner: <strong className="text-stone-200">{mission.planningUserName}</strong></>
            )}
            {mission.missionTime && (
              <> • <span className="font-mono text-sky-300">{mission.missionTime}</span></>
            )}
          </>
        }
        headerBadges={
          <>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${getMissionStatusBadgeClasses(
                mission.status
              )}`}
            >
              {mission.statusLabel}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30">
              {mission.taskingName}
            </span>
            {mission.squadronName && (
              <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-stone-900 text-stone-300 border border-stone-800 flex items-center gap-1">
                <ShieldChevron className="w-3 h-3 text-amber-400" />
                {mission.squadronName}
              </span>
            )}
            {sortiesWithAar.length > 0 && (
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {sortiesWithAar.length} AAR Filed
              </span>
            )}
            {isUserAttendingAny && (
              <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                ✓ Attending Sortie
              </span>
            )}
          </>
        }
        headerActions={
          <>
            <ShareLinkButton
              target={{
                type: 'campaigns',
                campaignId: campaign.id,
                subTab: 'missions',
                missionId: mission.id,
                missionSection: activeSection,
              }}
              label="Share"
              size="sm"
            />
            {mission.discordThreadUrl && (
              <button
                type="button"
                onClick={() => onOpenExternal(mission.discordThreadUrl)}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <DiscordLogo className="w-4 h-4" />
                <span className="hidden sm:inline">Briefing Thread</span>
                <ArrowSquareOut className="w-3.5 h-3.5" />
              </button>
            )}

            {canInlineEditMission && (
              <button
                type="button"
                disabled={isPublishingDiscord}
                onClick={() => void handlePublishMissionDiscord()}
                className="px-2.5 py-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/45 text-indigo-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title={
                  mission.discordThreadUrl
                    ? 'Sync mission briefing & intel changes to existing Discord thread'
                    : 'Publish this mission briefing thread to Discord'
                }
              >
                {isPublishingDiscord ? (
                  <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                ) : mission.discordThreadUrl ? (
                  <ArrowsClockwise className="w-3.5 h-3.5" />
                ) : (
                  <DiscordLogo className="w-4 h-4" weight="fill" />
                )}
                <span className="hidden sm:inline">
                  {isPublishingDiscord
                    ? 'Publishing...'
                    : mission.discordThreadUrl
                      ? 'Sync Discord'
                      : 'Publish to Discord'}
                </span>
              </button>
            )}

            {canInlineEditMission && (
              <button
                type="button"
                disabled={isUpdatingMissionStatus}
                onClick={() => void handleToggleMissionComplete()}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                  mission.status === 'completed'
                    ? 'bg-stone-800/60 hover:bg-stone-700/60 border-stone-700 text-stone-300 hover:text-stone-100'
                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                }`}
                title={
                  mission.status === 'completed'
                    ? 'Reopen this mission (set status back to Active)'
                    : 'Mark this mission as Completed'
                }
              >
                {isUpdatingMissionStatus ? (
                  <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                ) : mission.status === 'completed' ? (
                  <ArrowsClockwise className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">
                  {isUpdatingMissionStatus
                    ? 'Updating...'
                    : mission.status === 'completed'
                      ? 'Reopen Mission'
                      : 'Mark Complete'}
                </span>
              </button>
            )}

            {onOpenOnMap && (
              <button
                type="button"
                onClick={() => {
                  setMinimizeSignal((n) => n + 1);
                  onOpenOnMap(mission.id);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Focus mission on tactical map & dock briefing bar"
              >
                <MapTrifold weight="duotone" className="w-4 h-4" />
                <span className="hidden sm:inline">Open on Map</span>
              </button>
            )}
          </>
        }
        defaultWidth={1080}
        defaultHeight={860}
        minWidth={640}
        minHeight={420}
        minimizedSignal={minimizeSignal}
        ariaLabel="Mission Briefing"
      >

        {/* Discord Publish / Sync Status Banner */}
        {discordStatusNotice && (
          <div
            className={`px-4 py-2 border-b text-xs flex items-center justify-between gap-2 shrink-0 ${
              discordStatusNotice.level === 'success'
                ? 'bg-emerald-950/75 border-emerald-500/35 text-emerald-200'
                : 'bg-red-950/75 border-red-500/35 text-red-200'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              {discordStatusNotice.level === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
              ) : (
                <WarningCircle className="w-4 h-4 text-red-400 shrink-0" weight="fill" />
              )}
              <span className="truncate">{discordStatusNotice.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setDiscordStatusNotice(null)}
              className="p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ==================== TWO-PANE SIDEBAR + CONTENT BODY ==================== */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Navigation Sidebar */}
          <aside className="w-full md:w-64 lg:w-72 shrink-0 bg-stone-950/90 border-b md:border-b-0 md:border-r border-stone-800 flex flex-col justify-between p-3 sm:p-4 overflow-y-auto">
            <nav aria-label="Mission details sections" className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible pb-1 md:pb-0">
              {sidebarItems.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-all whitespace-nowrap shrink-0 text-left ${
                      isActive
                        ? 'bg-amber-500/15 border-amber-500/45 text-amber-300 font-bold shadow-sm'
                        : 'bg-stone-900/50 hover:bg-stone-900 border-stone-800/80 text-stone-300 hover:text-stone-100'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={isActive ? 'text-amber-400' : 'text-stone-500'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[11px] tabular-nums shrink-0 ${
                          isActive
                            ? 'bg-amber-500/25 text-amber-200 border border-amber-500/30'
                            : 'bg-stone-800 text-stone-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Quick Telemetry Summary (Desktop Sidebar Footer) */}
            <div className="hidden md:block mt-4 p-3.5 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2.5 text-xs">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-stone-400 border-b border-stone-800 pb-1.5">
                Mission Telemetry
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-400">Sorties</span>
                <span className="font-mono text-stone-200 font-bold">{sorties.length}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-400">Objectives</span>
                <span className="font-mono text-amber-300 font-bold">
                  {mission.completedObjectivesCount}/{mission.objectivesCount}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-400">Flights</span>
                <span className="font-mono text-sky-300 font-bold">{mission.flightsCount}</span>
              </div>
              {mission.totalRewardsSummary && mission.totalRewardsSummary !== 'None' && (
                <div className="pt-1.5 border-t border-stone-800 space-y-0.5">
                  <span className="text-[11px] text-stone-500 uppercase tracking-wider font-medium">Rewards Earned / Total</span>
                  <div className="font-mono text-amber-300 font-bold leading-snug">
                    {mission.earnedRewardsSummary} / {mission.totalRewardsSummary}
                  </div>
                </div>
              )}
              {mission.lat !== null &&
                mission.lat !== undefined &&
                mission.lng !== null &&
                mission.lng !== undefined && (
                  <div className="pt-1.5 border-t border-stone-800 flex items-center justify-between text-stone-400">
                    <span>Coords</span>
                    <span className="font-mono text-stone-200">
                      {mission.lat.toFixed(3)}°, {mission.lng.toFixed(3)}°
                    </span>
                  </div>
                )}
            </div>
          </aside>

          {/* Right Scrollable Content Pane */}
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-6 bg-stone-900/50">
            {/* ==================== SECTION 1: OVERVIEW & SMEAC ==================== */}
            {activeSection === 'overview' && (
              <div className="space-y-5">
                {/* Key Metadata Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400" />
                      <span>Execution Window</span>
                    </div>
                    <div className="text-xs font-semibold text-stone-100 mt-1">
                      {mission.missionTime ||
                        (mission.startTime
                          ? formatDateTimeShort(mission.startTime)
                          : 'See Sortie Schedule')}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                      <GlobeHemisphereWest className="w-3.5 h-3.5 text-sky-400" />
                      <span>Tasking &amp; Squadron</span>
                    </div>
                    <div className="text-xs font-semibold text-stone-100 mt-1 truncate">
                      {mission.taskingName}
                    </div>
                    <div className="text-xs text-stone-400 mt-0.5 truncate">
                      {mission.squadronName || 'Multi-Squadron Tasking'}
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800 flex flex-col justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="truncate">Area of Responsibility</span>
                      </div>
                      <div className="text-xs font-semibold text-stone-100 mt-1 truncate">
                        {formatAorSummary(mission.aor) || 'Primary Target Point'}
                      </div>
                      <div className="text-xs font-mono text-stone-400 mt-0.5 truncate">
                        {mission.lat !== null &&
                        mission.lat !== undefined &&
                        mission.lng !== null &&
                        mission.lng !== undefined
                          ? `${mission.lat.toFixed(4)}°, ${mission.lng.toFixed(4)}°`
                          : 'See Tactical Map'}
                      </div>
                    </div>
                    {canInlineEditMission && (
                      <button
                        type="button"
                        onClick={() => {
                          if (onDrawAorOnMainMap) {
                            onDrawAorOnMainMap({
                              missionId: mission.id,
                              missionName: mission.name,
                              targetKind: 'mission',
                              initialAor: toAorInput(mission.aor),
                              missionCoords:
                                mission.lat != null && mission.lng != null
                                  ? { lat: mission.lat, lng: mission.lng }
                                  : null,
                              returnSection: 'overview',
                            });
                          } else {
                            setAorDrawTarget({ kind: 'mission' });
                          }
                        }}
                        className="self-start px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                        title="Draw or edit Mission AOR on tactical map"
                      >
                        <MapTrifold className="w-3.5 h-3.5 shrink-0" weight="duotone" />
                        <span>{mission.aor?.type ? 'Edit AOR on Map' : 'Draw AOR on Map'}</span>
                      </button>
                    )}
                  </div>

                  <div className="p-3.5 rounded-2xl bg-stone-950/90 border border-stone-800">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 flex items-center gap-1.5">
                      <WarningCircle className="w-3.5 h-3.5 text-amber-400" />
                      <span>Weather (METAR)</span>
                    </div>
                    <div className="text-xs font-mono text-stone-200 mt-1 line-clamp-2">
                      {mission.weather || 'Standard Theater WX'}
                    </div>
                  </div>
                </div>

                {/* General Overview Briefing */}
                {(mission.descriptionHtml || canInlineEditMission) && (
                  <div className="p-5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                        <Note className="w-4 h-4" />
                        <span>General Overview Briefing</span>
                      </h3>
                      {canInlineEditMission && inlineEditKey !== 'description' && (
                        <button
                          type="button"
                          onClick={() => startInlineEdit('description', mission.descriptionHtml)}
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-[11px] font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          {mission.descriptionHtml ? (
                            <>
                              <PencilSimple className="w-3 h-3" />
                              <span>Edit</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" />
                              <span>Add Briefing</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {inlineEditKey === 'description' ? (
                      <div className="space-y-2.5">
                        {inlineError && (
                          <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                            {inlineError}
                          </div>
                        )}
                        <MarkdownEditor
                          value={inlineDraft}
                          onChange={setInlineDraft}
                          placeholder="Write mission overview briefing (Markdown)..."
                          minHeightClass="min-h-[140px]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setInlineEditKey(null)}
                            className="h-8 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSavingInline}
                            onClick={() => void handleSaveInlineBlock()}
                            className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {isSavingInline ? (
                              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" weight="bold" />
                            )}
                            <span>Save Briefing</span>
                          </button>
                        </div>
                      </div>
                    ) : mission.descriptionHtml ? (
                      <div
                        className={`${TACTICAL_PROSE_CLASSES} sm:text-sm [&_p]:mb-2 [&_strong]:text-amber-300`}
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(normalizeTacticalHtml(mission.descriptionHtml)) }}
                      />
                    ) : (
                      <p className="text-xs text-stone-500 italic">
                        No overview briefing yet. Click &ldquo;Add Briefing&rdquo; to write one in Markdown.
                      </p>
                    )}
                  </div>
                )}

                {/* SMEAC Operational Orders */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <Crosshair className="w-4 h-4 text-amber-400" />
                      <span>SMEAC Operational Orders</span>
                    </h3>
                    <span className="text-xs tabular-nums text-stone-400">
                      {smeacCount}/5 Paragraphs Populated
                    </span>
                  </div>

                  {smeacCount === 0 && !mission.descriptionHtml && !canInlineEditMission ? (
                    <div className="p-6 rounded-2xl bg-stone-950/60 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                      No detailed SMEAC briefing paragraphs have been published for this mission yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {SMEAC_SECTIONS.map((sec) => {
                        const html = mission.smeac?.[sec.key];
                        const isEditingThis = inlineEditKey === sec.key;
                        if (!html && !canInlineEditMission) return null;
                        return (
                          <div
                            key={sec.key}
                            className="p-4 rounded-2xl bg-stone-950/75 border border-stone-800 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                                {sec.label}
                              </div>
                              {canInlineEditMission && !isEditingThis && (
                                <button
                                  type="button"
                                  onClick={() => startInlineEdit(sec.key, html)}
                                  className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-[11px] font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer transition-colors"
                                >
                                  {html ? (
                                    <>
                                      <PencilSimple className="w-3 h-3" />
                                      <span>Edit</span>
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="w-3 h-3" />
                                      <span>Add</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>

                            {isEditingThis ? (
                              <div className="space-y-2.5">
                                {inlineError && (
                                  <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                                    {inlineError}
                                  </div>
                                )}
                                <MarkdownEditor
                                  value={inlineDraft}
                                  onChange={setInlineDraft}
                                  placeholder={`Write ${sec.label} in Markdown...`}
                                  minHeightClass="min-h-[120px]"
                                />
                                <div className="flex items-center justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setInlineEditKey(null)}
                                    className="h-8 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingInline}
                                    onClick={() => void handleSaveInlineBlock()}
                                    className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                  >
                                    {isSavingInline ? (
                                      <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" weight="bold" />
                                    )}
                                    <span>Save</span>
                                  </button>
                                </div>
                              </div>
                            ) : html ? (
                              <div
                                className={`${TACTICAL_PROSE_CLASSES} sm:text-sm [&_p]:mb-2`}
                                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(normalizeTacticalHtml(html)) }}
                              />
                            ) : (
                              <p className="text-xs text-stone-500 italic">
                                Not populated yet.
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Mission Media & Briefing Slides */}
                {mission.images.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-sky-400" />
                      <span>Mission Media &amp; Briefing Slides ({mission.images.length})</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {mission.images.map((imgUrl, idx) => (
                        <button
                          key={`${mission.id}-slide-${idx}`}
                          type="button"
                          onClick={() =>
                            setLightboxImage({
                              url: imgUrl,
                              title: `${mission.name} — Slide ${idx + 1}`,
                            })
                          }
                          className="group relative aspect-video rounded-2xl overflow-hidden border border-stone-800 bg-stone-950 hover:border-sky-500/50 transition-all text-left"
                        >
                          <img
                            src={imgUrl}
                            alt={`${mission.name} slide ${idx + 1}`}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            loading="lazy"
                          />
                          <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-stone-950/85 border border-stone-700 text-[11px] font-medium text-sky-300">
                            Expand
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ==================== SECTION 2: OBJECTIVES & REWARDS ==================== */}
            {activeSection === 'objectives' && (
              <div className="space-y-6">
                {/* Resource Rewards Breakdown */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <Coins weight="duotone" className="w-4 h-4 text-amber-400" />
                      <span>Contract Payouts &amp; Resource Rewards</span>
                    </h3>
                    {mission.totalRewardsSummary && mission.totalRewardsSummary !== 'None' && (
                      <span className="text-xs font-mono text-amber-300">
                        Earned: <strong>{mission.earnedRewardsSummary}</strong> /{' '}
                        {mission.totalRewardsSummary}
                      </span>
                    )}
                  </div>

                  {mission.rewardsBreakdown.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {mission.rewardsBreakdown.map((item) => {
                        const style =
                          RESOURCE_STYLE_MAP[item.type] || RESOURCE_STYLE_MAP.command_points;
                        return (
                          <div
                            key={item.type}
                            className={`p-3.5 rounded-2xl border ${style.border} bg-gradient-to-br ${style.gradient} space-y-2`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-300 truncate">
                                {item.label}
                              </span>
                              <div className={`p-1.5 rounded-lg border shrink-0 ${style.iconBox}`}>
                                {renderResourceIcon(item.type, 'w-4 h-4')}
                              </div>
                            </div>
                            <div className={`text-lg font-bold font-display tabular-nums ${style.text}`}>
                              +{item.total.toLocaleString()}{' '}
                              <span className={`text-xs font-mono ${style.accent}`}>{item.shortLabel}</span>
                            </div>
                            <div className="flex items-center justify-between text-xs tabular-nums text-stone-400">
                              <span>
                                Earned:{' '}
                                <strong className="text-stone-200">
                                  {item.earned.toLocaleString()}
                                </strong>
                              </span>
                              {item.isFullyEarned && (
                                <span className="text-emerald-400 font-semibold">✓ Full</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : mission.rewardBadges.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {mission.rewardBadges.map((badge) => (
                        <span
                          key={badge.type}
                          className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-mono font-bold flex items-center gap-1.5"
                        >
                          {renderResourceIcon(badge.type, 'w-4 h-4 text-amber-400')}
                          <span>
                            +{badge.amount.toLocaleString()} {badge.label}
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-xs text-stone-500 text-center">
                      No specific resource rewards configured for this mission.
                    </div>
                  )}
                </div>

                {/* Tactical Objectives List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <Target weight="duotone" className="w-4 h-4 text-amber-400" />
                      <span>
                        Tactical Objectives ({mission.completedObjectivesCount}/
                        {mission.objectivesCount} Complete)
                      </span>
                    </h3>
                    {canInlineEditMission && !isEditingObjectives && (
                      <button
                        type="button"
                        onClick={openEditObjectives}
                        className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <PencilSimple className="w-3.5 h-3.5" />
                        <span>Edit Objectives</span>
                      </button>
                    )}
                  </div>

                  {isEditingObjectives && (
                    <div className="p-4 rounded-2xl bg-stone-950/90 border border-amber-500/35 space-y-3">
                      {inlineError && (
                        <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                          {inlineError}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-300">
                          Editing Tactical Objectives &amp; Points
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setObjectivesDraft((prev) => [
                              ...prev,
                              {
                                title: '',
                                points: '25',
                                priority: 'medium',
                                resource_type: 'command_points',
                                status: 'pending',
                                squadron_ids: [],
                              },
                            ])
                          }
                          className="h-7 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Objective</span>
                        </button>
                      </div>
                      <div className="space-y-2">
                        {objectivesDraft.map((obj, idx) => (
                          <div
                            key={idx}
                            draggable
                            onDragStart={() => setDraggingDraftObjIdx(idx)}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragOverDraftObjIdx !== idx) setDragOverDraftObjIdx(idx);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              if (draggingDraftObjIdx !== null && draggingDraftObjIdx !== idx) {
                                moveObjectiveDraft(draggingDraftObjIdx, idx);
                              }
                              setDraggingDraftObjIdx(null);
                              setDragOverDraftObjIdx(null);
                            }}
                            onDragEnd={() => {
                              setDraggingDraftObjIdx(null);
                              setDragOverDraftObjIdx(null);
                            }}
                            className={`p-3 rounded-xl bg-stone-900/90 border space-y-2 transition-colors ${
                              dragOverDraftObjIdx === idx && draggingDraftObjIdx !== idx
                                ? 'border-amber-400 bg-amber-500/5'
                                : 'border-stone-800'
                            }`}
                          >
                            <div className="flex items-center gap-1.5">
                              <span
                                className="p-0.5 text-stone-500 hover:text-stone-300 cursor-grab active:cursor-grabbing shrink-0"
                                title="Drag to reorder objective"
                              >
                                <DotsSixVertical className="w-4 h-4" weight="bold" />
                              </span>
                              <span className="text-[10px] font-mono font-bold text-stone-500 w-5 text-center shrink-0">
                                #{idx + 1}
                              </span>
                              <input
                                type="text"
                                value={obj.title}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) => (i === idx ? { ...o, title: e.target.value } : o))
                                  )
                                }
                                placeholder={`Objective #${idx + 1}`}
                                className="flex-1 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                              />
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveObjectiveDraft(idx, idx - 1)}
                                title="Move up"
                                className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === objectivesDraft.length - 1}
                                onClick={() => moveObjectiveDraft(idx, idx + 1)}
                                title="Move down"
                                className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setObjectivesDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg bg-stone-950 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                                title="Remove objective"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <input
                                type="number"
                                min={0}
                                value={obj.points}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) => (i === idx ? { ...o, points: e.target.value } : o))
                                  )
                                }
                                placeholder="Points"
                                className="h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-amber-300 font-mono"
                              />
                              <select
                                value={obj.resource_type}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) => (i === idx ? { ...o, resource_type: e.target.value } : o))
                                  )
                                }
                                className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                              >
                                <option value="command_points">Credits</option>
                                <option value="airframe_credits">Fleet Credits</option>
                                <option value="isr_credits">ISR Credits</option>
                                <option value="logistics_points">Logistics Pts</option>
                              </select>
                              <select
                                value={obj.priority}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) =>
                                      i === idx ? { ...o, priority: e.target.value as 'low' | 'medium' | 'high' } : o
                                    )
                                  )
                                }
                                className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                              >
                                <option value="high">High</option>
                                <option value="medium">Medium</option>
                                <option value="low">Low</option>
                              </select>
                              <select
                                value={obj.status}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) => (i === idx ? { ...o, status: e.target.value } : o))
                                  )
                                }
                                className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                              >
                                <option value="pending">Pending</option>
                                <option value="active">Active</option>
                                <option value="completed">Completed</option>
                                <option value="failed">Failed</option>
                              </select>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-stone-800/70">
                              <input
                                type="text"
                                value={obj.mgrs || ''}
                                onChange={(e) =>
                                  setObjectivesDraft((prev) =>
                                    prev.map((o, i) => (i === idx ? { ...o, mgrs: e.target.value } : o))
                                  )
                                }
                                placeholder="Target MGRS (e.g. 37T EE 1234 5678)"
                                className="flex-1 min-w-[180px] h-7 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-200 placeholder:text-stone-500"
                              />
                              <button
                                type="button"
                                onClick={() => setAorDrawTarget({ kind: 'objective_draft', index: idx })}
                                className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <MapTrifold className="w-3.5 h-3.5" weight="duotone" />
                                <span>{formatAorSummary(obj.aor) || 'Draw AOR on Map'}</span>
                              </button>
                              {obj.aor && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setObjectivesDraft((prev) =>
                                      prev.map((o, i) => (i === idx ? { ...o, aor: null } : o))
                                    )
                                  }
                                  className="text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                                >
                                  Clear AOR
                                </button>
                              )}
                            </div>
                            {squadronsList.length > 0 && (
                              <div className="pt-1.5 border-t border-stone-800/70 space-y-1">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] uppercase tracking-wider text-stone-500">
                                    Tasked Squadrons{' '}
                                    {obj.squadron_ids.length === 0
                                      ? '(Any / Joint)'
                                      : `(${obj.squadron_ids.length} selected)`}
                                  </span>
                                  {obj.squadron_ids.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setObjectivesDraft((prev) =>
                                          prev.map((o, i) => (i === idx ? { ...o, squadron_ids: [] } : o))
                                        )
                                      }
                                      className="text-[10px] text-stone-400 hover:text-stone-200 cursor-pointer"
                                    >
                                      Clear
                                    </button>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {squadronsList.map((sq) => {
                                    const isSelected = obj.squadron_ids.includes(sq.id);
                                    return (
                                      <button
                                        key={sq.id}
                                        type="button"
                                        onClick={() =>
                                          setObjectivesDraft((prev) =>
                                            prev.map((o, i) =>
                                              i === idx
                                                ? {
                                                    ...o,
                                                    squadron_ids: isSelected
                                                      ? o.squadron_ids.filter((id) => id !== sq.id)
                                                      : [...o.squadron_ids, sq.id],
                                                  }
                                                : o
                                            )
                                          )
                                        }
                                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                          isSelected
                                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-200 font-semibold'
                                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                                        }`}
                                        title={sq.name}
                                      >
                                        {sq.emblemUrl && (
                                          <img
                                            src={sq.emblemUrl}
                                            alt={sq.abbreviation || sq.name}
                                            className="w-3.5 h-3.5 object-contain shrink-0"
                                          />
                                        )}
                                        <span>{sq.abbreviation || sq.name}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setIsEditingObjectives(false)}
                          className="h-8 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSavingInline}
                          onClick={() => void handleSaveObjectives()}
                          className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isSavingInline && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                          <span>Save Objectives</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {mission.objectives.length === 0 ? (
                    <div className="p-8 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center text-xs text-stone-500">
                      No discrete tactical objectives defined for this mission yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {mission.objectives.map((obj, idx) => {
                        const prio = getPriorityBadge(obj.priority);
                        const stat = getObjectiveStatusBadge(obj.status, obj.isCompleted);
                        const objAor = formatAorSummary(obj.aor);

                        return (
                          <div
                            key={`${mission.id}-modal-obj-${idx}`}
                            className={`p-4 rounded-2xl border transition-all space-y-2.5 ${
                              obj.isCompleted
                                ? 'bg-emerald-950/20 border-emerald-500/35'
                                : 'bg-stone-950/75 border-stone-800'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-[11px] font-mono font-bold text-stone-400">
                                    OBJ #{(obj.index ?? idx) + 1}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold uppercase tracking-wider ${prio.classes}`}
                                  >
                                    {prio.label}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold uppercase tracking-wider ${stat.classes}`}
                                  >
                                    {stat.label}
                                  </span>
                                  {obj.points !== undefined && obj.points > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-mono font-bold inline-flex items-center gap-1">
                                      {renderResourceIcon(
                                        obj.resourceType || 'command_points',
                                        'w-3 h-3'
                                      )}
                                      +{obj.points.toLocaleString()}{' '}
                                      {obj.resourceShortLabel || 'CR'}
                                    </span>
                                  )}
                                </div>

                                <h4
                                  className={`text-sm font-bold leading-snug ${
                                    obj.isCompleted
                                      ? 'text-stone-400 line-through decoration-emerald-500/60'
                                      : 'text-stone-100'
                                  }`}
                                >
                                  {obj.objective || obj.name}
                                </h4>
                              </div>

                              {canInlineEditMission && !isEditingObjectives && (
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={togglingObjectiveIdx === idx}
                                    onClick={() => void handleToggleObjectiveComplete(idx)}
                                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50 ${
                                      obj.isCompleted
                                        ? 'bg-stone-900 hover:bg-stone-800 border-stone-700 text-stone-400 hover:text-stone-200'
                                        : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-300'
                                    }`}
                                    title={
                                      obj.isCompleted
                                        ? 'Reopen this objective (set status back to Pending)'
                                        : 'Mark this objective as Completed'
                                    }
                                  >
                                    {togglingObjectiveIdx === idx ? (
                                      <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                                    ) : obj.isCompleted ? (
                                      <Circle className="w-3.5 h-3.5" />
                                    ) : (
                                      <CheckCircle className="w-3.5 h-3.5" />
                                    )}
                                    <span>{obj.isCompleted ? 'Reopen' : 'Complete'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingInline}
                                    onClick={() => {
                                      if (onDrawAorOnMainMap) {
                                        onDrawAorOnMainMap({
                                          missionId: mission.id,
                                          missionName: mission.name,
                                          targetKind: 'objective',
                                          objectiveIndex: idx,
                                          objectiveTitle: obj.objective || obj.name,
                                          initialAor: toAorInput(obj.aor),
                                          missionCoords:
                                            mission.lat != null && mission.lng != null
                                              ? { lat: mission.lat, lng: mission.lng }
                                              : null,
                                          returnSection: 'objectives',
                                        });
                                      } else {
                                        setAorDrawTarget({ kind: 'objective_direct', index: idx });
                                      }
                                    }}
                                    className="h-7 px-2.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors disabled:opacity-50"
                                    title="Click on the tactical map to draw Polygon, Circle, or Box AOR for this objective"
                                  >
                                    <MapTrifold className="w-3.5 h-3.5" weight="duotone" />
                                    <span>{objAor ? 'Edit AOR on Map' : 'Draw AOR on Map'}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {(obj.mgrs ||
                              objAor ||
                              (obj.squadrons && obj.squadrons.length > 0)) && (
                              <div className="pt-2 border-t border-stone-800/70 flex flex-wrap items-center gap-2 text-xs">
                                {obj.mgrs && (
                                  <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 font-mono text-stone-300">
                                    MGRS: <strong className="text-amber-300">{obj.mgrs}</strong>
                                  </span>
                                )}
                                {objAor && (
                                  <span className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-sky-300">
                                    {objAor}
                                  </span>
                                )}
                                {obj.squadrons &&
                                  obj.squadrons.map((sq) => (
                                    <span
                                      key={sq.id}
                                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-200"
                                    >
                                      {sq.emblemUrl && (
                                        <img
                                          src={sq.emblemUrl}
                                          alt={sq.name}
                                          className="w-3.5 h-3.5 object-contain"
                                        />
                                      )}
                                      <span>{sq.abbreviation || sq.name}</span>
                                    </span>
                                  ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ==================== SECTION 3: SORTIES & ROSTER ==================== */}
            {activeSection === 'sorties' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <CalendarBlank className="w-4 h-4 text-amber-400" />
                      <span>Scheduled Sorties &amp; Flight Rosters ({sorties.length})</span>
                    </h3>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Inspect confirmed squadron attendance or open any sortie directly inside the Event Calendar to manage your RSVP.
                    </p>
                  </div>
                  {canInlineEditMission && (
                    <button
                      type="button"
                      onClick={openNewSortieForm}
                      className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" weight="bold" />
                      <span>Schedule Sortie</span>
                    </button>
                  )}
                </div>

                {sorties.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                      <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={sortieSearchQuery}
                        onChange={(e) => setSortieSearchQuery(e.target.value)}
                        placeholder="Search by name, number, or date..."
                        className="w-full h-8 pl-8 pr-7 rounded-lg bg-stone-950 border border-stone-800 focus:border-amber-500/50 text-xs text-stone-200 placeholder:text-stone-600 outline-none transition-colors"
                      />
                      {sortieSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setSortieSearchQuery('')}
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded text-stone-500 hover:text-stone-200 cursor-pointer transition-colors"
                          title="Clear search"
                          aria-label="Clear search"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setSortieSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))
                      }
                      className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      title={
                        sortieSortOrder === 'newest'
                          ? 'Showing newest first — click to sort oldest first'
                          : 'Showing oldest first — click to sort newest first'
                      }
                    >
                      <ArrowsDownUp className="w-3.5 h-3.5 text-amber-400" />
                      <span>{sortieSortOrder === 'newest' ? 'Newest first' : 'Oldest first'}</span>
                    </button>

                    <div className="inline-flex items-center gap-1">
                      {(
                        [
                          { key: 'all', label: 'All' },
                          { key: 'concluded', label: 'Concluded' },
                          { key: 'aar', label: 'AAR Filed' },
                          { key: 'open', label: 'Open' },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() => setSortieFilter(chip.key)}
                          className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                            sortieFilter === chip.key
                              ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                              : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    <div className="ml-auto flex items-center gap-2">
                      {visibleSorties.length !== sorties.length && (
                        <span className="text-[11px] text-stone-500 tabular-nums">
                          Showing {visibleSorties.length} of {sorties.length}
                        </span>
                      )}
                      {(() => {
                        const allCollapsed =
                          visibleSorties.length > 0 &&
                          visibleSorties.every((s) => Boolean(collapsedSortieIds[s.id]));
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (allCollapsed) {
                                setCollapsedSortieIds({});
                              } else {
                                const next: Record<number, boolean> = {};
                                visibleSorties.forEach((s) => {
                                  next[s.id] = true;
                                });
                                setCollapsedSortieIds(next);
                              }
                            }}
                            className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            title={allCollapsed ? 'Expand all sorties' : 'Collapse all sorties'}
                          >
                            {allCollapsed ? (
                              <CaretDown className="w-3.5 h-3.5" />
                            ) : (
                              <CaretUp className="w-3.5 h-3.5" />
                            )}
                            <span>{allCollapsed ? 'Expand All' : 'Collapse All'}</span>
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {sorties.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center space-y-2">
                    <AirplaneTakeoff className="w-9 h-9 text-stone-600 mx-auto" />
                    <p className="text-sm font-semibold text-stone-300">No Sorties Scheduled Yet</p>
                    <p className="text-xs text-stone-500">
                      Execution dates and sortie sign-up rosters will appear here once scheduled by mission planners.
                    </p>
                  </div>
                ) : visibleSorties.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center space-y-2">
                    <MagnifyingGlass className="w-9 h-9 text-stone-600 mx-auto" />
                    <p className="text-sm font-semibold text-stone-300">
                      No Sorties Match Your Filters
                    </p>
                    <p className="text-xs text-stone-500">
                      Try adjusting the search query or filter chips above to find the sortie you need.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleSorties.map((sortie) => {
                      const isSortieCollapsed = Boolean(collapsedSortieIds[sortie.id]);
                      const grouped = groupAttendeeRoster(
                        sortie.attendees || [],
                        callsignOverrides
                      );
                      const userAtt = userSession?.id
                        ? sortie.attendees.find(
                            (a) => a.discordId && String(a.discordId) === String(userSession.id)
                          )
                        : undefined;
                      const matchingCalEvent = upcomingCalendarEvents.find(
                        (ev) => ev.type === 'campaign' && ev.id === sortie.id
                      );
                      const liveCanManageCallsigns = Boolean(
                        sortie.canManageCallsigns || matchingCalEvent?.can_manage_callsigns
                      );
                      const canManageCallsigns =
                        import.meta.env.DEV &&
                        devPermissionOverrides.enabled &&
                        devPermissionOverrides.trainingPermissions?.canManageSortieCallsigns !==
                          undefined
                          ? Boolean(
                              devPermissionOverrides.trainingPermissions.canManageSortieCallsigns
                            )
                          : liveCanManageCallsigns;

                      return (
                        <div
                          key={sortie.id}
                          className="rounded-2xl border border-stone-800 bg-stone-950/75 p-4 sm:p-5 space-y-4"
                        >
                          {/* Sortie Header */}
                          <div
                            className={`flex flex-col lg:flex-row lg:items-start justify-between gap-3 ${
                              isSortieCollapsed ? '' : 'pb-3 border-b border-stone-800/80'
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedSortieIds((prev) => ({
                                      ...prev,
                                      [sortie.id]: !prev[sortie.id],
                                    }))
                                  }
                                  className="text-sm font-bold font-display text-amber-300 hover:text-amber-200 flex items-center gap-1.5 cursor-pointer transition-colors"
                                  title={isSortieCollapsed ? 'Expand sortie details' : 'Collapse sortie details'}
                                >
                                  {isSortieCollapsed ? (
                                    <CaretDown className="w-3.5 h-3.5 text-stone-400" />
                                  ) : (
                                    <CaretUp className="w-3.5 h-3.5 text-stone-400" />
                                  )}
                                  <AirplaneTakeoff weight="duotone" className="w-4 h-4" />
                                  {sortie.name}
                                </button>

                                {canInlineEditMission && (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEditSortieForm(sortie);
                                      }}
                                      className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-400 hover:text-amber-300 transition-colors cursor-pointer"
                                      title="Edit Sortie"
                                      aria-label="Edit Sortie"
                                    >
                                      <PencilSimple className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleDeleteSortie(sortie.id, sortie.name);
                                      }}
                                      className="p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 transition-colors cursor-pointer"
                                      title="Delete Sortie"
                                      aria-label="Delete Sortie"
                                    >
                                      <Trash className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}

                                {sortie.canComplete && !sortie.isConcluded && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (matchingCalEvent) {
                                        setSortieCompletionOpenId((prev) =>
                                          prev === sortie.id ? null : sortie.id
                                        );
                                      } else {
                                        openSortieInCalendar(sortie.id, {
                                          missionId: mission.id,
                                          missionSection: 'sorties',
                                        });
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                                    title="Complete this sortie — file AAR & attendance"
                                  >
                                    <CheckCircle className="w-3.5 h-3.5" />
                                    <span>Complete Sortie</span>
                                  </button>
                                )}

                                {canPlanFlightPlans && (
                                  <button
                                    type="button"
                                    disabled={planningSortieId === sortie.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handlePlanForSortie(sortie);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                                    title="Plan for this Sortie"
                                    aria-label="Plan for this Sortie"
                                  >
                                    {planningSortieId === sortie.id ? (
                                      <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <AirplaneTilt className="w-3.5 h-3.5" />
                                    )}
                                    <span>Plan</span>
                                  </button>
                                )}

                                {sortie.hasAar ? (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                                    AAR Filed
                                  </span>
                                ) : sortie.isConcluded ? (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-stone-800 text-stone-400 border border-stone-700">
                                    Concluded
                                  </span>
                                ) : sortie.isSignupOpen ? (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/35">
                                    Sign-up Open
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/35">
                                    Cut-off Passed
                                  </span>
                                )}

                                {userAtt && (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500 text-stone-950">
                                    ✓ You: {userAtt.flightCallsign || userAtt.roleLabel}
                                  </span>
                                )}

                                {sortie.allowOpfor && (
                                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold tabular-nums bg-rose-950/50 text-rose-300 border border-rose-500/30">
                                    OPFOR ({sortie.opforCount}
                                    {sortie.opforSlots ? `/${sortie.opforSlots}` : ''})
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-300">
                                <span className="flex items-center gap-1.5 font-mono">
                                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                                  <span>
                                    {sortie.scheduledAt
                                      ? formatDateTimeShort(sortie.scheduledAt)
                                      : 'TBD'}
                                  </span>
                                </span>

                                {sortie.signupCutoffAt && (
                                  <span className="flex items-center gap-1 text-stone-400">
                                    <Lock className="w-3 h-3 text-stone-500" />
                                    <span>Cut-off: <span className="font-mono">{formatDateTimeShort(sortie.signupCutoffAt)}</span></span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Continuity & External Links */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  openSortieInCalendar(sortie.id, {
                                    missionId: mission.id,
                                    missionSection: 'sorties',
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/15 transition-colors"
                              >
                                <CalendarBlank weight="bold" className="w-3.5 h-3.5" />
                                <span>
                                  {sortie.isSignupOpen
                                    ? 'Open & RSVP in Calendar'
                                    : 'View in Event Calendar'}
                                </span>
                              </button>

                              {sortie.hasAar && (
                                <button
                                  type="button"
                                  onClick={() => setActiveSection('aar')}
                                  className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                                >
                                  <Sword className="w-3.5 h-3.5" />
                                  <span>View AAR</span>
                                </button>
                              )}

                              {sortie.discordEventUrl && (
                                <button
                                  type="button"
                                  onClick={() => onOpenExternal(sortie.discordEventUrl)}
                                  className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1 transition-colors"
                                >
                                  <DiscordLogo className="w-3.5 h-3.5" />
                                  <span>Event</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {!isSortieCollapsed && (
                            <>
                              {/* Inline Sortie Completion Workbench (AAR & Attendance) */}
                              {sortieCompletionOpenId === sortie.id && matchingCalEvent && (
                                <SortieAarWorkbench
                                  event={matchingCalEvent}
                                  collapsible
                                  onCompleted={async () => {
                                    setSortieCompletionOpenId(null);
                                    await refreshCampaigns();
                                  }}
                                />
                              )}

                              {/* Support Slots Allocation Strip */}
                          {(sortie.gameMasterSlots > 0 ||
                            sortie.jtacSlots > 0 ||
                            sortie.atcSlots > 0 ||
                            sortie.gciSlots > 0) && (
                            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                              <span className="text-stone-400 text-[11px] uppercase tracking-wider font-semibold">
                                Support Slots:
                              </span>
                              {sortie.gameMasterSlots > 0 && (
                                <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-amber-500/10 border border-amber-500/25 text-amber-300">
                                  GM {sortie.gameMasterCount}/{sortie.gameMasterSlots}
                                </span>
                              )}
                              {sortie.jtacSlots > 0 && (
                                <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-emerald-500/10 border border-emerald-500/25 text-emerald-300">
                                  JTAC {sortie.jtacCount}/{sortie.jtacSlots}
                                </span>
                              )}
                              {sortie.atcSlots > 0 && (
                                <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-cyan-500/10 border border-cyan-500/25 text-cyan-300">
                                  ATC {sortie.atcCount}/{sortie.atcSlots}
                                </span>
                              )}
                              {sortie.gciSlots > 0 && (
                                <span className="px-2 py-0.5 rounded font-mono text-[11px] bg-indigo-500/10 border border-indigo-500/25 text-indigo-300">
                                  GCI {sortie.gciCount}/{sortie.gciSlots}
                                </span>
                              )}
                            </div>
                          )}

                          {/* Sortie Briefing Notes */}
                          {sortie.notesHtml ? (
                            <div className="bg-stone-900/70 px-4 py-3 rounded-xl border border-stone-800/80 overflow-hidden">
                              <div
                                className={TACTICAL_PROSE_CLASSES}
                                dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(normalizeTacticalHtml(sortie.notesHtml)) }}
                              />
                            </div>
                          ) : sortie.notes ? (
                            <p className="text-xs text-stone-300 whitespace-pre-line bg-stone-900/70 px-4 py-3 rounded-xl border border-stone-800/80 leading-relaxed">
                              {sortie.notes}
                            </p>
                          ) : null}

                          {/* Registered Flight Roster */}
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-stone-200 flex items-center gap-1.5 tabular-nums">
                                <Users className="w-3.5 h-3.5 text-amber-400" />
                                {sortie.hasAar
                                  ? `Attendance (${sortie.attendedCount} Attended / ${sortie.absentCount} Absent)`
                                  : `Registered Roster (${sortie.attendeesCount})`}
                              </span>
                            </div>

                            {sortie.attendees.length === 0 ? (
                              <div className="p-4 rounded-xl border border-dashed border-stone-800 text-center text-xs text-stone-500">
                                No pilots or support personnel signed up for this sortie yet.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                {Object.entries(grouped.bluforBySquadron).map(
                                  ([sqnName, list]) => (
                                    <div
                                      key={sqnName}
                                      className="rounded-xl border border-stone-800 bg-stone-900/70 overflow-hidden"
                                    >
                                      <div className="px-3 py-1.5 bg-stone-900 border-b border-stone-800 flex items-center justify-between text-xs">
                                        <span className="font-semibold text-amber-300 truncate">
                                          {sqnName}
                                        </span>
                                        <span className="text-stone-400 tabular-nums shrink-0">
                                          {list.length} Pilot{list.length === 1 ? '' : 's'}
                                        </span>
                                      </div>
                                      <div className="divide-y divide-stone-800/60">
                                        {list.map((att) => {
                                          const isAbsent =
                                            sortie.hasAar && att.isPresent === false;
                                          return (
                                            <div
                                              key={att.id}
                                              className={`px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                                                isAbsent ? 'opacity-60' : ''
                                              }`}
                                            >
                                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                                {(callsignOverrides[att.id] ||
                                                  att.flightCallsign ||
                                                  canManageCallsigns) && (
                                                  <AttendeeCallsignControl
                                                    eventType="campaign"
                                                    sortieId={sortie.id}
                                                    attendeeId={att.id}
                                                    pilotName={att.callsign}
                                                    currentCallsign={
                                                      callsignOverrides[att.id] ?? att.flightCallsign
                                                    }
                                                    canManage={canManageCallsigns}
                                                    isAbsent={isAbsent}
                                                    onSaved={(newCs) =>
                                                      handleAttendeeCallsignSaved(att.id, newCs)
                                                    }
                                                  />
                                                )}
                                                <span
                                                  className={`font-semibold truncate ${
                                                    isAbsent
                                                      ? 'line-through text-stone-500'
                                                      : 'text-stone-100'
                                                  }`}
                                                >
                                                  {att.callsign}
                                                </span>
                                                <span
                                                  className={`px-1.5 py-0.2 rounded border text-[11px] font-semibold uppercase ${getRoleBadgeClass(
                                                    att.role
                                                  )}`}
                                                >
                                                  {att.roleLabel}
                                                </span>
                                                {att.isAugmentee && <AugmenteeBadge />}
                                                {sortie.hasAar &&
                                                  (att.isPresent === false ? (
                                                    <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-semibold uppercase">
                                                      Absent
                                                    </span>
                                                  ) : att.xpAwarded ? (
                                                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-mono font-bold">
                                                      +500 XP
                                                    </span>
                                                  ) : null)}
                                              </div>
                                              <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-300 shrink-0">
                                                {att.isSupport
                                                  ? att.roleLabel
                                                  : att.airframeAbbreviation ||
                                                    att.airframeName ||
                                                    'TBD'}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )
                                )}

                                {grouped.opfor.length > 0 && (
                                  <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 overflow-hidden">
                                    <div className="px-3 py-1.5 bg-rose-500/10 border-b border-rose-500/30 flex items-center justify-between text-xs">
                                      <span className="font-semibold text-rose-300">
                                        OPFOR Aggressor Element
                                      </span>
                                      <span className="text-rose-300/80 tabular-nums">
                                        {grouped.opfor.length} Pilot
                                        {grouped.opfor.length === 1 ? '' : 's'}
                                      </span>
                                    </div>
                                    <div className="divide-y divide-rose-500/20">
                                      {grouped.opfor.map((att) => (
                                        <div
                                          key={att.id}
                                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                                        >
                                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                            {(callsignOverrides[att.id] ||
                                              att.flightCallsign ||
                                              canManageCallsigns) && (
                                              <AttendeeCallsignControl
                                                eventType="campaign"
                                                sortieId={sortie.id}
                                                attendeeId={att.id}
                                                pilotName={att.callsign}
                                                currentCallsign={
                                                  callsignOverrides[att.id] ?? att.flightCallsign
                                                }
                                                canManage={canManageCallsigns}
                                                isOpfor
                                                onSaved={(newCs) =>
                                                  handleAttendeeCallsignSaved(att.id, newCs)
                                                }
                                              />
                                            )}
                                            <span className="font-semibold text-rose-200 truncate">
                                              {att.callsign}
                                            </span>
                                            {att.isAugmentee && <AugmenteeBadge />}
                                          </div>
                                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-rose-500/30 text-[11px] font-mono text-rose-300 shrink-0">
                                            {att.airframeAbbreviation ||
                                              att.airframeName ||
                                              'OPFOR'}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== SECTION 4: AFTER ACTION REPORTS (AAR & BDA) ==================== */}
            {activeSection === 'aar' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                    <Sword className="w-4 h-4 text-cyan-400" />
                    <span>After Action Reports &amp; BDA ({sortiesWithAar.length})</span>
                  </h3>
                </div>

                {sortiesWithAar.length === 0 ? (
                  <div className="p-8 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center space-y-2">
                    <Sword className="w-9 h-9 text-stone-600 mx-auto" />
                    <p className="text-sm font-semibold text-stone-300">
                      No After Action Reports Filed Yet
                    </p>
                    <p className="text-xs text-stone-500 max-w-md mx-auto">
                      AARs, friendly and enemy loss assessments, debrief notes, gun camera recordings, and BDA photography will appear here once submitted after sortie execution.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {sortiesWithAar.map((sortie) => {
                      const bdaVideos = sortie.bdaMediaItems.filter((m) => m.isVideo);
                      const bdaImages = sortie.bdaMediaItems.filter((m) => !m.isVideo);

                      return (
                        <div
                          key={`aar-${sortie.id}`}
                          className="rounded-2xl border border-cyan-500/30 bg-stone-950/80 p-5 space-y-4 shadow-lg"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-bold font-display text-cyan-300">
                                  {sortie.name} — After Action Report
                                </span>
                                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] tabular-nums font-semibold">
                                  {sortie.attendedCount} Attended / {sortie.absentCount} Absent
                                </span>
                                {(sortie.attendees || []).some((a) => a.isAugmentee) && (
                                  <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/40 text-violet-200 text-[11px] tabular-nums font-semibold">
                                    {(sortie.attendees || []).filter((a) => a.isAugmentee).length}{' '}
                                    Augmentee
                                    {(sortie.attendees || []).filter((a) => a.isAugmentee)
                                      .length === 1
                                      ? ''
                                      : 's'}
                                  </span>
                                )}
                              </div>
                              {sortie.scheduledAt && (
                                <p className="text-xs font-mono text-stone-400 mt-0.5">
                                  Flown: {formatDateTimeShort(sortie.scheduledAt)}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  openSortieInCalendar(sortie.id, {
                                    missionId: mission.id,
                                    missionSection: 'aar',
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                              >
                                <CalendarBlank className="w-3.5 h-3.5" />
                                <span>Calendar Record</span>
                              </button>

                              {sortie.aarDiscordMessageUrl && (
                                <button
                                  type="button"
                                  onClick={() => onOpenExternal(sortie.aarDiscordMessageUrl)}
                                  className="px-2.5 py-1.5 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/30 text-indigo-300 text-xs font-medium flex items-center gap-1.5 transition-colors"
                                >
                                  <DiscordLogo className="w-3.5 h-3.5" />
                                  <span>Discord AAR</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Friendly & Enemy Losses */}
                          {(sortie.ourLossesHtml ||
                            sortie.ourLosses ||
                            sortie.enemyLossesHtml ||
                            sortie.enemyLosses) && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {(sortie.ourLossesHtml || sortie.ourLosses) && (
                                <div className="px-4 py-3 rounded-xl bg-rose-950/25 border border-rose-500/30 space-y-1.5 overflow-hidden">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                                    Friendly Losses
                                  </div>
                                  {sortie.ourLossesHtml ? (
                                    <div
                                      className={`${TACTICAL_PROSE_CLASSES} text-rose-200`}
                                      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(sortie.ourLossesHtml) }}
                                    />
                                  ) : (
                                    <p className="text-xs text-rose-200 whitespace-pre-line leading-relaxed">
                                      {sortie.ourLosses}
                                    </p>
                                  )}
                                </div>
                              )}

                              {(sortie.enemyLossesHtml || sortie.enemyLosses) && (
                                <div className="px-4 py-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-1.5 overflow-hidden">
                                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                                    Estimated Enemy Losses
                                  </div>
                                  {sortie.enemyLossesHtml ? (
                                    <div
                                      className={`${TACTICAL_PROSE_CLASSES} text-emerald-200`}
                                      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(sortie.enemyLossesHtml) }}
                                    />
                                  ) : (
                                    <p className="text-xs text-emerald-200 whitespace-pre-line leading-relaxed">
                                      {sortie.enemyLosses}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* AAR Narrative Notes */}
                          {(sortie.aarNotesHtml || sortie.aarNotes) && (
                            <div className="px-4 py-3 rounded-xl bg-stone-900/80 border border-stone-800 space-y-1.5 overflow-hidden">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                                Debrief Narrative &amp; Summary
                              </div>
                              {sortie.aarNotesHtml ? (
                                <div
                                  className={`${TACTICAL_PROSE_CLASSES} sm:text-sm`}
                                  dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(sortie.aarNotesHtml) }}
                                />
                              ) : (
                                <p className="text-xs sm:text-sm text-stone-300 whitespace-pre-line leading-relaxed">
                                  {sortie.aarNotes}
                                </p>
                              )}
                            </div>
                          )}

                          {/* Gun Camera / Strike Videos */}
                          {bdaVideos.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-300 flex items-center gap-1.5">
                                <VideoCamera className="w-4 h-4 text-rose-400" />
                                <span>Gun Camera &amp; Strike Footage ({bdaVideos.length})</span>
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {bdaVideos.map((v, vIdx) => (
                                  <div
                                    key={`vid-${vIdx}`}
                                    className="aspect-video rounded-xl overflow-hidden border border-stone-800 bg-black"
                                  >
                                    <video
                                      controls
                                      preload="metadata"
                                      playsInline
                                      className="w-full h-full object-contain"
                                    >
                                      <source src={v.url} type={`video/${v.extension || 'mp4'}`} />
                                    </video>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* BDA Imagery Grid */}
                          {bdaImages.length > 0 && (
                            <div className="space-y-2">
                              <div className="text-[11px] font-semibold tracking-wider uppercase text-stone-300 flex items-center gap-1.5">
                                <ImageIcon className="w-4 h-4 text-cyan-400" />
                                <span>BDA Imagery ({bdaImages.length})</span>
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                                {bdaImages.map((img, iIdx) => (
                                  <button
                                    key={`bda-img-${iIdx}`}
                                    type="button"
                                    onClick={() =>
                                      setLightboxImage({
                                        url: img.url,
                                        title: `${sortie.name} — BDA (${img.filename})`,
                                      })
                                    }
                                    className="group relative aspect-video rounded-xl overflow-hidden border border-stone-800 bg-stone-950 hover:border-cyan-500/50 transition-all"
                                  >
                                    <img
                                      src={img.url}
                                      alt={img.filename}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                      loading="lazy"
                                    />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== SECTION 5: COMMS, FLIGHT PLANS, FLIGHTS & INTEL ==================== */}
            {activeSection === 'comms_packages' && (
              <div className="space-y-6">
                {/* Package & Net Frequencies */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <Radio weight="duotone" className="w-4 h-4 text-amber-400" />
                      <span>Package &amp; Net Frequencies ({mission.frequencies.length})</span>
                    </h3>
                    {canInlineEditMission && !isEditingFreqs && (
                      <button
                        type="button"
                        onClick={openEditFreqs}
                        className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-xs font-medium text-stone-300 hover:text-amber-300 inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <PencilSimple className="w-3.5 h-3.5" />
                        <span>Edit Frequencies</span>
                      </button>
                    )}
                  </div>

                  {isEditingFreqs && (
                    <div className="p-4 rounded-2xl bg-stone-950/90 border border-amber-500/35 space-y-3">
                      {inlineError && (
                        <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                          {inlineError}
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-amber-300">
                          Editing Mission Frequencies
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setFreqsDraft((prev) => [
                              ...prev,
                              { name: '', frequency: '', modulation: 'AM', band: 'UHF', notes: '' },
                            ])
                          }
                          className="h-7 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Frequency</span>
                        </button>
                      </div>
                      <div className="space-y-2">
                        {freqsDraft.map((freq, idx) => (
                          <div key={idx} className="p-2.5 rounded-xl bg-stone-900/90 border border-stone-800 space-y-1.5">
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={freq.name}
                                onChange={(e) =>
                                  setFreqsDraft((prev) =>
                                    prev.map((f, i) => (i === idx ? { ...f, name: e.target.value } : f))
                                  )
                                }
                                placeholder="Net Name"
                                className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                              />
                              <input
                                type="text"
                                value={freq.frequency}
                                onChange={(e) =>
                                  setFreqsDraft((prev) =>
                                    prev.map((f, i) => (i === idx ? { ...f, frequency: e.target.value } : f))
                                  )
                                }
                                placeholder="305.000"
                                className="sm:col-span-3 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-amber-300 font-mono"
                              />
                              <select
                                value={freq.modulation || 'AM'}
                                onChange={(e) =>
                                  setFreqsDraft((prev) =>
                                    prev.map((f, i) => (i === idx ? { ...f, modulation: e.target.value } : f))
                                  )
                                }
                                className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                              >
                                <option value="AM">AM</option>
                                <option value="FM">FM</option>
                              </select>
                              <select
                                value={freq.band || 'UHF'}
                                onChange={(e) =>
                                  setFreqsDraft((prev) =>
                                    prev.map((f, i) => (i === idx ? { ...f, band: e.target.value } : f))
                                  )
                                }
                                className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                              >
                                <option value="UHF">UHF</option>
                                <option value="VHF">VHF</option>
                                <option value="FM">FM</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => setFreqsDraft((prev) => prev.filter((_, i) => i !== idx))}
                                className="sm:col-span-1 p-1.5 rounded-lg bg-stone-950 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer justify-self-end"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <input
                              type="text"
                              value={freq.notes || ''}
                              onChange={(e) =>
                                setFreqsDraft((prev) =>
                                  prev.map((f, i) => (i === idx ? { ...f, notes: e.target.value } : f))
                                )
                              }
                              placeholder="Notes"
                              className="w-full h-7 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-300"
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsEditingFreqs(false)}
                          className="h-8 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isSavingInline}
                          onClick={() => void handleSaveFreqs()}
                          className="h-8 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isSavingInline && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                          <span>Save Frequencies</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {mission.frequencies.length === 0 ? (
                    <div className="p-4 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-xs text-stone-500 text-center">
                      No mission-wide radio frequencies configured.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-stone-800 bg-stone-950/75">
                      <table className="w-full text-left text-xs font-mono">
                        <thead className="bg-stone-900 border-b border-stone-800 font-sans text-[11px] uppercase tracking-wider text-stone-400">
                          <tr>
                            <th className="px-3.5 py-2.5">Agency / Station</th>
                            <th className="px-3.5 py-2.5">Frequency</th>
                            <th className="px-3.5 py-2.5">Band / Mod</th>
                            <th className="px-3.5 py-2.5">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-800/60">
                          {mission.frequencies.map((freq, idx) => (
                            <tr key={idx} className="hover:bg-stone-900/50">
                              <td className="px-3.5 py-2.5 font-sans font-bold text-stone-100">
                                {freq.name}
                              </td>
                              <td className="px-3.5 py-2.5 text-amber-300 font-bold">
                                {freq.frequency} MHz
                              </td>
                              <td className="px-3.5 py-2.5 text-sky-300">
                                {freq.band} / {freq.modulation}
                              </td>
                              <td className="px-3.5 py-2.5 font-sans text-stone-400">
                                {freq.notes || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Associated Flight Plans (Linked to ATC) */}
                <div className="space-y-2.5">
                  <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                    <AirplaneTilt weight="duotone" className="w-4 h-4 text-sky-400" />
                    <span>Associated Flight Plans ({mission.flightPlans.length})</span>
                  </h3>

                  {mission.flightPlans.length === 0 ? (
                    <div className="p-4 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-xs text-stone-500 text-center">
                      No filed or mission flight plans associated yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {mission.flightPlans.map((plan) => (
                        <div
                          key={plan.id}
                          className="p-3.5 rounded-2xl border border-stone-800 bg-stone-950/75 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display font-bold text-sm text-amber-300">
                                {plan.name}
                              </span>
                              <span className="px-1.5 py-0.2 rounded bg-stone-900 border border-stone-700 text-[11px] font-mono text-stone-400">
                                {plan.identifier}
                              </span>
                              {plan.isFiled && (
                                <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold inline-flex items-center gap-1">
                                  <CheckCircle className="w-3 h-3" />
                                  Filed
                                </span>
                              )}
                              {plan.airframeName && (
                                <span className="px-1.5 py-0.2 rounded bg-sky-500/10 border border-sky-500/30 text-sky-300 text-[11px] font-medium">
                                  {plan.airframeName}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-stone-400 flex flex-wrap items-center gap-2">
                              {(plan.departureAirfield || plan.destinationAirfield) && (
                                <span className="font-mono">
                                  {plan.departureAirfield || 'DEP'} &rarr;{' '}
                                  {plan.destinationAirfield || 'ARR'}
                                </span>
                              )}
                              {plan.authorName && (
                                <span>&bull; by {plan.authorName}</span>
                              )}
                              <span className="font-mono">&bull; {plan.waypointsCount} WPTs</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleOpenFlightPlanInAtc(plan.id)}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold shrink-0 transition-colors"
                          >
                            Open Flight Plan &rarr;
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Assigned Flight Packages */}
                {mission.flights.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                      <AirplaneTakeoff weight="duotone" className="w-4 h-4 text-emerald-400" />
                      <span>Assigned Flight Packages ({mission.flights.length})</span>
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {mission.flights.map((flight) => (
                        <div
                          key={flight.id}
                          className="p-3.5 rounded-2xl border border-stone-800 bg-stone-950/75 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-bold text-xs text-amber-300">
                              {flight.callsign}
                            </span>
                            {flight.frequency && (
                              <span className="text-xs font-mono text-sky-300">
                                {flight.frequency} MHz
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-1.5 text-[11px] font-medium text-stone-300">
                            {flight.task && (
                              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800">
                                {flight.task}
                              </span>
                            )}
                            {flight.airframeName && (
                              <span className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-sky-300">
                                {flight.airframeName}
                              </span>
                            )}
                            {flight.squadronName && (
                              <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800">
                                {flight.squadronName}
                              </span>
                            )}
                          </div>
                          {flight.slots.length > 0 && (
                            <div className="pt-1.5 border-t border-stone-800/70 space-y-1">
                              {flight.slots.map((slot) => (
                                <div
                                  key={slot.position}
                                  className="flex items-center justify-between text-[11px] font-mono"
                                >
                                  <span className="text-stone-400">#{slot.position}</span>
                                  <span
                                    className={
                                      slot.pilotName ? 'text-stone-100 font-semibold' : 'text-stone-500'
                                    }
                                  >
                                    {slot.pilotName || 'Open Slot'}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Linked Mission Intel Reports */}
                <div className="space-y-2.5">
                  <h3 className="font-display font-bold text-sm sm:text-base text-stone-100 flex items-center gap-2">
                    <Binoculars weight="duotone" className="w-4 h-4 text-emerald-400" />
                    <span>Linked Intel Reports ({linkedIntels.length})</span>
                  </h3>

                  {linkedIntels.length === 0 ? (
                    <div className="p-4 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-xs text-stone-500 text-center">
                      No intel reports directly linked to this mission.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {linkedIntels.map((intel) => (
                        <div
                          key={intel.id}
                          className="p-3.5 rounded-2xl border border-stone-800 bg-stone-950/75 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <span className="px-1.5 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold uppercase tracking-wider">
                                {intel.type}
                              </span>
                              <h4 className="text-xs font-bold text-stone-100 truncate">
                                {intel.title}
                              </h4>
                            </div>
                            {intel.discordMessageUrl && (
                              <button
                                type="button"
                                onClick={() => onOpenExternal(intel.discordMessageUrl)}
                                className="p-1.5 rounded-lg bg-stone-900 border border-stone-800 text-indigo-300 hover:border-indigo-500/40 shrink-0"
                                title="View on Discord"
                              >
                                <DiscordLogo className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          {intel.notes && (
                            <p className="text-xs text-stone-300 line-clamp-3 leading-relaxed">
                              {intel.notes}
                            </p>
                          )}
                          <div className="text-[11px] text-stone-500 flex items-center justify-between pt-1 border-t border-stone-800/70">
                            <span>{intel.reporterName || 'Squadron Pilot'}</span>
                            {intel.createdAt && <span className="font-mono">{formatDateTimeShort(intel.createdAt)}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </FloatingModalWindow>

      {/* ==================== SORTIE CREATE / EDIT MODAL ==================== */}
      <FloatingModalWindow
        isOpen={sortieEditorOpen}
        onClose={closeSortieEditor}
        onSubmit={handleSaveSortie}
        closeDisabled={isSavingSortie}
        defaultWidth={840}
        defaultHeight={740}
        minWidth={540}
        minHeight={420}
        title={
          editingSortieId !== null
            ? `Edit Sortie — ${sortieForm.name.trim() || 'Sortie'}`
            : 'Schedule New Sortie'
        }
        subtitle={`${campaign.name} • ${mission.name}`}
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <CalendarBlank className="w-4 h-4" />
          </div>
        }
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {sortieFormError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
                  <WarningCircle className="w-4 h-4 shrink-0 text-red-400" />
                  <span>{sortieFormError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Sortie Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={255}
                    value={sortieForm.name}
                    onChange={(e) => setSortieForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Sortie 1, Alpha Strike"
                    className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Scheduled At (Local)
                  </label>
                  <input
                    type="datetime-local"
                    value={sortieForm.scheduled_at}
                    onChange={(e) => setSortieForm((p) => ({ ...p, scheduled_at: e.target.value }))}
                    className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Signup Cutoff (Local)
                  </label>
                  <input
                    type="datetime-local"
                    value={sortieForm.signup_cutoff_at}
                    onChange={(e) =>
                      setSortieForm((p) => ({ ...p, signup_cutoff_at: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  />
                  <p className="text-[11px] text-stone-500 mt-1">
                    Leave blank to default to midnight 2 days prior to the scheduled date.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    XP Award *
                  </label>
                  <select
                    value={sortieForm.xp_reward}
                    onChange={(e) =>
                      setSortieForm((p) => ({ ...p, xp_reward: e.target.value }))
                    }
                    className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                  >
                    {EVENT_XP_REWARD_OPTIONS.map((xp) => (
                      <option key={xp} value={String(xp)}>
                        {xp === 0 ? '0 XP (No XP Award)' : `${xp.toLocaleString()} XP`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <div className="w-full px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center gap-2">
                    <CheckCircle className="w-3.5 h-3.5 shrink-0" weight="fill" />
                    <span>24h Pre-Sortie Check-In enabled automatically</span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-stone-950/70 border border-stone-800 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  OPFOR &amp; Support Slot Allocations
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end">
                  <label className="flex items-center gap-2 text-xs text-stone-200 h-9 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sortieForm.allow_opfor}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, allow_opfor: e.target.checked }))
                      }
                      className="accent-amber-500 rounded"
                    />
                    <span>OPFOR</span>
                  </label>
                  <div>
                    <label className="block text-[10px] uppercase text-stone-500 mb-1">
                      OPFOR Slots
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!sortieForm.allow_opfor}
                      value={sortieForm.opfor_slots}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, opfor_slots: e.target.value }))
                      }
                      placeholder="∞"
                      className="w-full h-9 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 disabled:opacity-40 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-stone-500 mb-1">
                      GM Slots
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={sortieForm.game_master_slots}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, game_master_slots: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-stone-500 mb-1">
                      JTAC Slots
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={sortieForm.jtac_slots}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, jtac_slots: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-stone-500 mb-1">
                      ATC Slots
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={sortieForm.atc_slots}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, atc_slots: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase text-stone-500 mb-1">
                      GCI Slots
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={sortieForm.gci_slots}
                      onChange={(e) =>
                        setSortieForm((p) => ({ ...p, gci_slots: e.target.value }))
                      }
                      className="w-full h-9 px-2.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Sortie Briefing Notes (Markdown)
                </label>
                <MarkdownEditor
                  value={sortieForm.notes}
                  onChange={(val) => setSortieForm((p) => ({ ...p, notes: val }))}
                  placeholder="Optional sortie instructions, package assignments, or push times..."
                  minHeightClass="min-h-[100px]"
                  compactPreview
                />
              </div>

              <div className="p-3 rounded-xl bg-indigo-950/30 border border-indigo-500/25 text-[11px] text-indigo-200/90 flex items-center gap-2">
                <DiscordLogo className="w-4 h-4 text-indigo-300 shrink-0" weight="fill" />
                <span>
                  {mission.discordThreadUrl
                    ? editingSortieId !== null
                      ? 'Saving changes will update the Discord sortie embed, scheduled event, and post an update notice in the mission thread.'
                      : 'Scheduling this sortie will create the Discord scheduled event and post the sortie notice in the mission thread.'
                    : 'This mission is not published to Discord yet. Use "Publish to Discord" on the mission to post its thread and sortie notices.'}
                </span>
              </div>
            </div>

            <div className="p-4 sm:px-5 bg-stone-950/90 border-t border-stone-800 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSavingSortie}
                onClick={closeSortieEditor}
                className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingSortie}
                className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
              >
                {isSavingSortie && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                <span>{editingSortieId !== null ? 'Save Changes' : 'Schedule Sortie'}</span>
              </button>
            </div>
      </FloatingModalWindow>

      {/* ==================== MISSION COMPLETE CONFIRMATION MODAL ==================== */}
      {confirmCompleteOpen && (
        <div
          className="fixed inset-0 !m-0 z-[1500] bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmCompleteOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-emerald-500/40 bg-stone-900 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 flex items-center justify-center shrink-0">
                  <CheckCircle className="w-6 h-6" weight="duotone" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="font-display font-bold text-base text-stone-100">
                    Mark Mission as Completed?
                  </h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Are you sure you want to mark{' '}
                    <span className="font-semibold text-stone-200">{mission.name}</span> as
                    completed? You can reopen it later if needed.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
                <button
                  type="button"
                  onClick={() => setConfirmCompleteOpen(false)}
                  className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-semibold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isUpdatingMissionStatus}
                  onClick={() => void executeMissionStatusUpdate('completed')}
                  className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isUpdatingMissionStatus ? (
                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle className="w-3.5 h-3.5" weight="bold" />
                  )}
                  <span>Mark Completed</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MEDIA LIGHTBOX OVERLAY ==================== */}
      {lightboxImage && (
        <div
          className="fixed inset-0 !m-0 z-[1450] bg-stone-950/65 backdrop-blur-md flex items-center justify-center p-4"
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="max-w-5xl w-full max-h-[90vh] flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs text-stone-200">
              <span className="font-bold truncate">{lightboxImage.title}</span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              className="w-full max-h-[82vh] object-contain rounded-2xl border border-stone-800 bg-stone-950"
            />
          </div>
        </div>
      )}

      <AorMapDrawModal
        isOpen={Boolean(aorDrawTarget)}
        title={
          aorDrawTarget?.kind === 'mission'
            ? 'Draw Mission Area of Responsibility (AOR)'
            : aorDrawTarget
              ? `Draw Objective #${aorDrawTarget.index + 1} AOR`
              : 'Draw AOR'
        }
        subtitle={
          aorDrawTarget?.kind === 'mission'
            ? mission.name
            : aorDrawTarget?.kind === 'objective_draft'
              ? objectivesDraft[aorDrawTarget.index]?.title || mission.name
              : aorDrawTarget?.kind === 'objective_direct'
                ? mission.objectives[aorDrawTarget.index]?.objective ||
                  mission.objectives[aorDrawTarget.index]?.name ||
                  mission.name
                : undefined
        }
        campaignId={campaign.id}
        theatreName={campaign.theatre}
        initialAor={
          aorDrawTarget?.kind === 'mission'
            ? toAorInput(mission.aor)
            : aorDrawTarget?.kind === 'objective_draft'
              ? toAorInput(objectivesDraft[aorDrawTarget.index]?.aor)
              : aorDrawTarget?.kind === 'objective_direct'
                ? toAorInput(mission.objectives[aorDrawTarget.index]?.aor)
                : null
        }
        defaultShape="polygon"
        missionCoords={
          mission.lat != null && mission.lng != null
            ? { lat: mission.lat, lng: mission.lng }
            : null
        }
        missionAor={aorDrawTarget?.kind !== 'mission' ? toAorInput(mission.aor) : null}
        onClose={() => setAorDrawTarget(null)}
        onApply={(result) => void handleApplyDrawnAor(result)}
      />
    </>,
    document.body
  );
};
