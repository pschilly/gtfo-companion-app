import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CalendarBlank,
  CaretLeft,
  CaretRight,
  CheckCircle,
  Eye,
  EyeSlash,
  FloppyDisk,
  Image as ImageIcon,
  Megaphone,
  NotePencil,
  PencilSimple,
  Plus,
  Trash,
  WarningCircle,
} from '@phosphor-icons/react';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownViewer } from './MarkdownViewer';
import {
  addMonthlyRecapItem,
  fetchMonthlyRecap,
  fetchMonthlyRecaps,
  MonthlyRecapCustomItem,
  MonthlyRecapCustomSection,
  MonthlyRecapDetail,
  MonthlyRecapSectionKey,
  MonthlyRecapSummary,
  publishMonthlyRecap,
  removeMonthlyRecapItem,
  updateMonthlyRecap,
  updateMonthlyRecapItem,
} from '../services/monthlyRecapService';

interface MonthlyRecapPanelProps {
  baseUrl: string;
  token?: string;
  onPublished?: (announcementId: number) => void;
}

const SECTION_LABELS: Record<MonthlyRecapSectionKey, string> = {
  awards: 'Awards Issued',
  promotions: 'Promotions',
  transfers: 'Transfers',
  bravo_zulus: 'Bravo Zulus',
  enlistments: 'Welcome Aboard',
  certificates: 'Qualifications',
  callsign_changes: 'Callsign Changes',
  elections: 'Elections',
  ops_snapshot: 'Ops Snapshot',
  campaign_update: 'Campaign Update',
  hero_image: 'Hero Image',
};

const CUSTOM_SECTION_OPTIONS: Array<{ value: MonthlyRecapCustomSection; label: string }> = [
  { value: 'general', label: 'Additional Notes' },
  { value: 'campaign_update', label: 'Campaign Update' },
  { value: 'awards', label: 'Awards Issued' },
  { value: 'promotions', label: 'Promotions' },
  { value: 'transfers', label: 'Transfers' },
  { value: 'bravo_zulus', label: 'Bravo Zulus' },
  { value: 'enlistments', label: 'Welcome Aboard' },
  { value: 'certificates', label: 'Qualifications' },
  { value: 'callsign_changes', label: 'Callsign Changes' },
  { value: 'elections', label: 'Elections' },
];

function formatShortDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function shiftPeriod(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export const MonthlyRecapPanel: React.FC<MonthlyRecapPanelProps> = ({
  baseUrl,
  token,
  onPublished,
}) => {
  const nowUtc = useMemo(() => new Date(), []);
  const [period, setPeriod] = useState<{ year: number; month: number }>({
    year: nowUtc.getUTCFullYear(),
    month: nowUtc.getUTCMonth() + 1,
  });
  const [summaries, setSummaries] = useState<MonthlyRecapSummary[]>([]);
  const [recap, setRecap] = useState<MonthlyRecapDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'draft' | 'preview'>('draft');

  // Local editable draft fields
  const [title, setTitle] = useState('');
  const [intro, setIntro] = useState('');
  const [outro, setOutro] = useState('');
  const [isDirty, setIsDirty] = useState(false);

  // Add / edit custom item form
  const [customSection, setCustomSection] = useState<MonthlyRecapCustomSection>('general');
  const [customTitle, setCustomTitle] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [isAddingItem, setIsAddingItem] = useState(false);

  const [confirmPublish, setConfirmPublish] = useState(false);

  const applyRecap = useCallback((next: MonthlyRecapDetail, preserveText = false) => {
    setRecap(next);
    if (!preserveText) {
      setTitle(next.title);
      setIntro(next.intro_markdown);
      setOutro(next.outro_markdown);
      setIsDirty(false);
    }
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3500);
  }, []);

  const loadList = useCallback(async () => {
    try {
      const res = await fetchMonthlyRecaps(baseUrl, token);
      if (res.success) {
        setSummaries(res.recaps);
      }
    } catch {
      // Non-fatal: active period request will surface errors if any.
    }
  }, [baseUrl, token]);

  const loadPeriod = useCallback(
    async (year: number, month: number) => {
      setIsLoading(true);
      setError(null);
      setConfirmPublish(false);
      try {
        const res = await fetchMonthlyRecap(baseUrl, year, month, token);
        if (res.success) {
          applyRecap(res.recap, false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load Monthly Recap draft.');
      } finally {
        setIsLoading(false);
      }
    },
    [applyRecap, baseUrl, token]
  );

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    void loadPeriod(period.year, period.month);
  }, [loadPeriod, period.month, period.year]);

  const handleSaveText = async () => {
    if (!recap) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateMonthlyRecap(
        baseUrl,
        period.year,
        period.month,
        {
          title: title.trim() || `GTFO Monthly Recap — ${recap.period_label}`,
          intro_markdown: intro,
          outro_markdown: outro,
        },
        token
      );
      applyRecap(res.recap, false);
      showToast('Draft saved.');
      void loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save draft.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleSection = async (key: MonthlyRecapSectionKey) => {
    if (!recap) return;
    const nextValue = !recap.section_settings[key];
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateMonthlyRecap(
        baseUrl,
        period.year,
        period.month,
        { section_settings: { [key]: nextValue } },
        token
      );
      applyRecap(res.recap, isDirty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update section setting.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleExclude = async (itemKey: string) => {
    if (!recap) return;
    const current = new Set(recap.excluded_keys);
    if (current.has(itemKey)) {
      current.delete(itemKey);
    } else {
      current.add(itemKey);
    }
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateMonthlyRecap(
        baseUrl,
        period.year,
        period.month,
        { excluded_keys: Array.from(current) },
        token
      );
      applyRecap(res.recap, isDirty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update item inclusion.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectHeroImage = async (heroId: number | null) => {
    if (!recap) return;
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateMonthlyRecap(
        baseUrl,
        period.year,
        period.month,
        { featured_hero_image_id: heroId },
        token
      );
      applyRecap(res.recap, isDirty);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update featured hero image.');
    } finally {
      setIsSaving(false);
    }
  };

  const resetCustomItemForm = () => {
    setEditingItemId(null);
    setCustomTitle('');
    setCustomBody('');
  };

  const handleStartEditCustomItem = (item: MonthlyRecapCustomItem) => {
    setEditingItemId(item.id);
    setCustomSection(item.section);
    setCustomTitle(item.title);
    setCustomBody(item.body);
    setError(null);
  };

  const handleAddCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim() && !customBody.trim()) return;
    setIsAddingItem(true);
    setError(null);
    try {
      const payload = {
        section: customSection,
        title: customTitle.trim() || undefined,
        body: customBody.trim() || undefined,
      };
      const res = editingItemId
        ? await updateMonthlyRecapItem(
            baseUrl,
            period.year,
            period.month,
            editingItemId,
            payload,
            token
          )
        : await addMonthlyRecapItem(baseUrl, period.year, period.month, payload, token);
      applyRecap(res.recap, isDirty);
      const wasEditing = editingItemId !== null;
      resetCustomItemForm();
      showToast(wasEditing ? 'Note updated.' : 'Note added to draft.');
      void loadList();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : editingItemId
            ? 'Failed to update note.'
            : 'Failed to add note.'
      );
    } finally {
      setIsAddingItem(false);
    }
  };

  const handleRemoveCustomItem = async (itemId: string) => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await removeMonthlyRecapItem(baseUrl, period.year, period.month, itemId, token);
      if (editingItemId === itemId) {
        resetCustomItemForm();
      }
      applyRecap(res.recap, isDirty);
      void loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove note.');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!recap) return;
    setIsPublishing(true);
    setError(null);
    try {
      if (isDirty) {
        await updateMonthlyRecap(
          baseUrl,
          period.year,
          period.month,
          {
            title: title.trim() || `GTFO Monthly Recap — ${recap.period_label}`,
            intro_markdown: intro,
            outro_markdown: outro,
          },
          token
        );
      }
      const res = await publishMonthlyRecap(baseUrl, period.year, period.month, '#deb553', token);
      applyRecap(res.recap, false);
      setConfirmPublish(false);
      showToast(
        res.posted_to_discord
          ? 'Monthly Recap published to News & Discord!'
          : 'Monthly Recap published to Task Force News.'
      );
      void loadList();
      if (onPublished && res.announcement_id) {
        onPublished(res.announcement_id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish Monthly Recap.');
    } finally {
      setIsPublishing(false);
    }
  };

  const renderToggleRow = (
    itemKey: string,
    excluded: boolean,
    primary: React.ReactNode,
    secondary?: React.ReactNode,
    dateIso?: string | null
  ) => (
    <div
      key={itemKey}
      className={`flex items-start justify-between gap-3 px-3 py-2 rounded-lg border transition-colors ${
        excluded
          ? 'bg-stone-950/30 border-stone-800/60 opacity-50'
          : 'bg-stone-950/70 border-stone-800/80'
      }`}
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className={`text-xs text-stone-200 ${excluded ? 'line-through' : ''}`}>{primary}</div>
        {secondary && <div className="text-[11px] text-stone-400 break-words">{secondary}</div>}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {dateIso && <span className="text-[10px] text-stone-500">{formatShortDate(dateIso)}</span>}
        <button
          type="button"
          onClick={() => void handleToggleExclude(itemKey)}
          disabled={isSaving}
          className={`p-1.5 rounded-md border text-[11px] cursor-pointer transition-colors ${
            excluded
              ? 'border-stone-700 text-stone-400 hover:text-emerald-300 hover:border-emerald-500/40'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-rose-500/10 hover:text-rose-300 hover:border-rose-500/30'
          }`}
          title={excluded ? 'Include in recap' : 'Exclude from recap'}
        >
          {excluded ? <EyeSlash className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );

  const opsTotal = recap
    ? recap.data.ops_snapshot.operation_sorties +
      recap.data.ops_snapshot.training_sorties +
      recap.data.ops_snapshot.opfor_sorties +
      recap.data.ops_snapshot.augmentee_sorties
    : 0;

  return (
    <div className="space-y-5">
      {/* Period Selector & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-stone-900/70 border border-stone-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPeriod((p) => shiftPeriod(p.year, p.month, -1))}
            className="p-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
            title="Previous month"
          >
            <CaretLeft className="w-4 h-4" />
          </button>
          <div className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 flex items-center gap-2">
            <CalendarBlank className="w-4 h-4 text-amber-400" />
            <span className="text-sm font-bold text-stone-100">
              {recap?.period_label ?? `${period.year}-${String(period.month).padStart(2, '0')}`}
            </span>
            {recap && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                  recap.status === 'published'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                }`}
              >
                {recap.status}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPeriod((p) => shiftPeriod(p.year, p.month, 1))}
            className="p-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
            title="Next month"
          >
            <CaretRight className="w-4 h-4" />
          </button>
          {summaries.length > 0 && (
            <select
              value={`${period.year}-${period.month}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split('-').map(Number);
                if (y && m) setPeriod({ year: y, month: m });
              }}
              className="ml-2 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-300"
            >
              {summaries.map((s) => (
                <option key={s.id} value={`${s.period_year}-${s.period_month}`}>
                  {s.period_label} ({s.status})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-stone-950 border border-stone-800 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('draft')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                viewMode === 'draft'
                  ? 'bg-stone-800 text-amber-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Curate Draft
            </button>
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-stone-800 text-amber-300'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Preview Brief
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadPeriod(period.year, period.month)}
            disabled={isLoading}
            className="px-3 py-2 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {recap && recap.status === 'draft' && (
            <button
              type="button"
              onClick={() => setConfirmPublish(true)}
              disabled={isPublishing || isLoading}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Publish Announcement
            </button>
          )}
        </div>
      </div>

      {/* Feedback banners */}
      {toast && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
          <WarningCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {recap?.status === 'published' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>
              Published on {formatShortDate(recap.published_at)}
              {recap.published_by_name ? ` by ${recap.published_by_name}` : ''}.
            </span>
          </div>
          {recap.announcement_discord_jump_url && (
            <a
              href={recap.announcement_discord_jump_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-sky-300 hover:underline font-medium"
            >
              View in Discord <ArrowSquareOut className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {confirmPublish && recap && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-amber-100">
            <strong>Publish &ldquo;{title || recap.title}&rdquo;?</strong> This will create a Task
            Force Announcement and post the standard Discord embed to the announcements channel.
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmPublish(false)}
              className="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handlePublish()}
              disabled={isPublishing}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isPublishing ? 'Publishing...' : 'Confirm & Publish'}
            </button>
          </div>
        </div>
      )}

      {isLoading && !recap ? (
        <div className="p-10 text-center text-sm text-stone-400">Loading Monthly Recap draft...</div>
      ) : recap && viewMode === 'preview' ? (
        <div className="p-6 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-4">
          <div className="border-b border-stone-800 pb-3">
            <h2 className="text-xl font-bold text-stone-100">{title || recap.title}</h2>
            <p className="text-xs text-stone-400 mt-0.5">
              Preview of how the Monthly Recap will appear in Task Force News &amp; Announcements.
            </p>
          </div>
          <MarkdownViewer content={recap.compiled_markdown} />
        </div>
      ) : recap ? (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* Left 2 columns: Editable Draft + Auto-Pulled Sections */}
          <div className="xl:col-span-2 space-y-5">
            {/* Title / Intro / Outro */}
            <div className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Draft Header &amp; Closing
                </h3>
                <button
                  type="button"
                  onClick={() => void handleSaveText()}
                  disabled={isSaving || !isDirty}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <FloppyDisk className="w-3.5 h-3.5" />
                  Save Text
                </button>
              </div>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setIsDirty(true);
                }}
                placeholder="Recap title"
                className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
              <textarea
                value={intro}
                onChange={(e) => {
                  setIntro(e.target.value);
                  setIsDirty(true);
                }}
                rows={3}
                placeholder="Optional intro / Commander's note (Markdown supported)..."
                className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
              <textarea
                value={outro}
                onChange={(e) => {
                  setOutro(e.target.value);
                  setIsDirty(true);
                }}
                rows={2}
                placeholder="Optional closing / looking ahead note (Markdown supported)..."
                className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            {/* Section toggles */}
            <div className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                Included Sections
              </h3>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SECTION_LABELS) as MonthlyRecapSectionKey[]).map((key) => {
                  const active = recap.section_settings[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => void handleToggleSection(key)}
                      disabled={isSaving}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                        active
                          ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                          : 'bg-stone-950 border-stone-800 text-stone-500 hover:text-stone-300'
                      }`}
                    >
                      {SECTION_LABELS[key]}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Ops Snapshot */}
            {recap.section_settings.ops_snapshot && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                {[
                  ['Total Sorties', opsTotal],
                  ['Ops', recap.data.ops_snapshot.operation_sorties],
                  ['Training', recap.data.ops_snapshot.training_sorties],
                  ['OPFOR', recap.data.ops_snapshot.opfor_sorties],
                  ['Events', recap.data.ops_snapshot.calendar_events],
                  ['Active Members', recap.data.ops_snapshot.active_members],
                ].map(([label, val]) => (
                  <div
                    key={String(label)}
                    className="p-3 rounded-xl bg-stone-900/70 border border-stone-800 text-center"
                  >
                    <div className="text-lg font-bold text-amber-300">{val}</div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-400">
                      {label}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Auto-pulled sections */}
            <div className="space-y-4">
              {recap.section_settings.campaign_update && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                      Campaign Update
                      {recap.data.campaign_update?.campaign?.name
                        ? ` — ${recap.data.campaign_update.campaign.name}`
                        : ''}
                    </h4>
                    {recap.data.campaign_update?.campaign && (
                      <span className="text-[11px] text-stone-400">
                        {[
                          recap.data.campaign_update.campaign.theatre_name,
                          recap.data.campaign_update.campaign.era
                            ? `${recap.data.campaign_update.campaign.era} Era`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </div>

                  {!recap.data.campaign_update ? (
                    <p className="text-xs text-stone-500">No active operational campaign found.</p>
                  ) : (
                    <div className="space-y-3">
                      {/* Campaign progress bar */}
                      <div className="p-3 rounded-xl bg-stone-950/70 border border-stone-800/80 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-stone-300 font-semibold">
                            Campaign Progress
                          </span>
                          <span className="text-amber-300 font-bold">
                            {recap.data.campaign_update.campaign.progress_percentage}%
                            {recap.data.campaign_update.campaign.total_missions > 0
                              ? ` (${recap.data.campaign_update.campaign.completed_missions_total}/${recap.data.campaign_update.campaign.total_missions} missions)`
                              : ''}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden">
                          <div
                            className="h-full bg-amber-400 rounded-full transition-all"
                            style={{
                              width: `${Math.min(100, Math.max(0, recap.data.campaign_update.campaign.progress_percentage))}%`,
                            }}
                          />
                        </div>
                      </div>

                      {/* Completed missions this month */}
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
                          Recent Missions Completed (
                          {recap.data.campaign_update.completed_missions.length})
                        </div>
                        {recap.data.campaign_update.completed_missions.length === 0 ? (
                          <p className="text-xs text-stone-500">
                            No missions completed during this period.
                          </p>
                        ) : (
                          recap.data.campaign_update.completed_missions.map((m) =>
                            renderToggleRow(
                              m.key,
                              m.excluded,
                              <>
                                <strong>{m.name}</strong>
                                {m.type ? ` (${m.type})` : ''}
                              </>,
                              [
                                m.objectives_total > 0
                                  ? `${m.objectives_completed}/${m.objectives_total} objectives`
                                  : null,
                                m.sorties_in_period > 0
                                  ? `${m.sorties_in_period} sortie${m.sorties_in_period === 1 ? '' : 's'} this month`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || undefined,
                              m.occurred_at
                            )
                          )
                        )}
                      </div>

                      {/* Sorties flown in period */}
                      {recap.data.campaign_update.sorties_flown.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-300/90">
                            Sorties Flown ({recap.data.campaign_update.sorties_flown.length})
                          </div>
                          <div className="space-y-1.5">
                            {recap.data.campaign_update.sorties_flown.map((s) => (
                              <div
                                key={s.id}
                                className="flex items-start justify-between gap-3 px-3 py-2 rounded-lg border bg-stone-950/70 border-stone-800/80"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="text-xs text-stone-200 flex flex-wrap items-center gap-1.5">
                                    <strong>{s.mission_name}</strong>
                                    <span className="text-stone-400">— {s.name}</span>
                                    {s.has_aar && (
                                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                                        AAR
                                      </span>
                                    )}
                                  </div>
                                  {s.aar_excerpt && (
                                    <div className="text-[11px] text-stone-400 break-words">
                                      {s.aar_excerpt}
                                    </div>
                                  )}
                                </div>
                                {s.scheduled_at && (
                                  <span className="text-[10px] text-stone-500 shrink-0">
                                    {formatShortDate(s.scheduled_at)}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Active & Upcoming missions */}
                      {recap.data.campaign_update.active_missions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-300">
                            Current &amp; Upcoming Operations (
                            {recap.data.campaign_update.active_missions.length})
                          </div>
                          {recap.data.campaign_update.active_missions.map((m) =>
                            renderToggleRow(
                              m.key,
                              m.excluded,
                              <>
                                <strong>{m.name}</strong>
                                <span className="ml-1.5 text-[10px] uppercase tracking-wider text-amber-300/90">
                                  {m.status}
                                </span>
                                {m.type ? ` · ${m.type}` : ''}
                              </>,
                              m.next_sortie_at
                                ? `Next sortie: ${formatShortDate(m.next_sortie_at)}`
                                : undefined
                            )
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {recap.section_settings.awards && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Awards Issued ({recap.data.awards.length})
                  </h4>
                  {recap.data.awards.length === 0 ? (
                    <p className="text-xs text-stone-500">No awards issued this month.</p>
                  ) : (
                    recap.data.awards.map((a) =>
                      renderToggleRow(
                        a.key,
                        a.excluded,
                        <>
                          <strong>{a.member_name}</strong> — <em>{a.award_name}</em>
                        </>,
                        a.citation,
                        a.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.promotions && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Promotions ({recap.data.promotions.length})
                  </h4>
                  {recap.data.promotions.length === 0 ? (
                    <p className="text-xs text-stone-500">No promotions recorded this month.</p>
                  ) : (
                    recap.data.promotions.map((p) =>
                      renderToggleRow(
                        p.key,
                        p.excluded,
                        <>
                          <strong>{p.member_name}</strong> — {p.details}
                        </>,
                        undefined,
                        p.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.transfers && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Transfers ({recap.data.transfers.length})
                  </h4>
                  {recap.data.transfers.length === 0 ? (
                    <p className="text-xs text-stone-500">No processed transfers this month.</p>
                  ) : (
                    recap.data.transfers.map((t) =>
                      renderToggleRow(
                        t.key,
                        t.excluded,
                        <>
                          <strong>{t.member_name}</strong> — {t.transfer_type} to{' '}
                          <strong>{t.target}</strong>
                        </>,
                        undefined,
                        t.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.bravo_zulus && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Bravo Zulus ({recap.data.bravo_zulus.length})
                  </h4>
                  {recap.data.bravo_zulus.length === 0 ? (
                    <p className="text-xs text-stone-500">No approved Bravo Zulus this month.</p>
                  ) : (
                    recap.data.bravo_zulus.map((b) =>
                      renderToggleRow(
                        b.key,
                        b.excluded,
                        <>
                          <strong>{b.member_name}</strong>
                          {b.title ? ` (${b.title})` : ''}
                        </>,
                        `${b.body} — from ${b.author_name}`,
                        b.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.enlistments && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                    Welcome Aboard ({recap.data.enlistments.length})
                  </h4>
                  {recap.data.enlistments.length === 0 ? (
                    <p className="text-xs text-stone-500">No new enlistments this month.</p>
                  ) : (
                    recap.data.enlistments.map((e) =>
                      renderToggleRow(
                        e.key,
                        e.excluded,
                        <>
                          <strong>{e.member_name}</strong>
                        </>,
                        e.details || undefined,
                        e.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.certificates && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                    Qualifications &amp; Certifications ({recap.data.certificates.length})
                  </h4>
                  {recap.data.certificates.length === 0 ? (
                    <p className="text-xs text-stone-500">No certifications issued this month.</p>
                  ) : (
                    recap.data.certificates.map((c) =>
                      renderToggleRow(
                        c.key,
                        c.excluded,
                        <>
                          <strong>{c.member_name}</strong> — {c.certificate_name}
                        </>,
                        undefined,
                        c.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.callsign_changes && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                    Callsign Changes ({recap.data.callsign_changes.length})
                  </h4>
                  {recap.data.callsign_changes.length === 0 ? (
                    <p className="text-xs text-stone-500">No callsign changes this month.</p>
                  ) : (
                    recap.data.callsign_changes.map((c) =>
                      renderToggleRow(
                        c.key,
                        c.excluded,
                        <>
                          <strong>{c.member_name}</strong> — {c.details}
                        </>,
                        undefined,
                        c.occurred_at
                      )
                    )
                  )}
                </section>
              )}

              {recap.section_settings.elections && (
                <section className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-stone-300">
                    Leadership &amp; Elections ({recap.data.elections.length})
                  </h4>
                  {recap.data.elections.length === 0 ? (
                    <p className="text-xs text-stone-500">No concluded elections this month.</p>
                  ) : (
                    recap.data.elections.map((el) =>
                      renderToggleRow(
                        el.key,
                        el.excluded,
                        <strong>{el.title}</strong>,
                        el.term_year ? `Term ${el.term_year}` : undefined,
                        el.occurred_at
                      )
                    )
                  )}
                </section>
              )}
            </div>
          </div>

          {/* Right column: Council Custom Items + Hero Image Picker */}
          <div className="space-y-5">
            <div className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <NotePencil className="w-4 h-4 text-amber-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    {editingItemId ? 'Edit Council Note' : 'Add Council Note'}
                  </h3>
                </div>
                {editingItemId && (
                  <button
                    type="button"
                    onClick={resetCustomItemForm}
                    disabled={isAddingItem}
                    className="text-[11px] text-stone-400 hover:text-stone-200 cursor-pointer disabled:opacity-40"
                  >
                    Cancel
                  </button>
                )}
              </div>
              <form onSubmit={(e) => void handleAddCustomItem(e)} className="space-y-2.5">
                <select
                  value={customSection}
                  onChange={(e) => setCustomSection(e.target.value as MonthlyRecapCustomSection)}
                  className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200"
                >
                  {CUSTOM_SECTION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="Headline / shoutout (optional)"
                  className="w-full px-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
                />
                <MarkdownEditor
                  value={customBody}
                  onChange={setCustomBody}
                  placeholder="Details or message to include in the brief (Markdown supported)..."
                  minHeightClass="min-h-[140px]"
                  maxLength={1500}
                  compactPreview
                  disabled={isAddingItem}
                />
                <button
                  type="submit"
                  disabled={isAddingItem || (!customTitle.trim() && !customBody.trim())}
                  className="w-full px-3 py-2 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {editingItemId ? (
                    <>
                      <FloppyDisk className="w-3.5 h-3.5" />
                      Save Changes
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      Add to Running Draft
                    </>
                  )}
                </button>
              </form>

              {recap.custom_items.length > 0 && (
                <div className="pt-2 border-t border-stone-800 space-y-2">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Council Additions ({recap.custom_items.length})
                  </h4>
                  {recap.custom_items.map((item) => {
                    const isEditingThis = editingItemId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-2.5 rounded-lg bg-stone-950/70 border flex items-start justify-between gap-2 ${
                          isEditingThis ? 'border-amber-500/60 ring-1 ring-amber-500/30' : 'border-stone-800'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-[10px] uppercase tracking-wider text-amber-400/80">
                            {item.section.replace('_', ' ')} • {item.author_name}
                          </div>
                          {item.title && (
                            <div className="text-xs font-semibold text-stone-200">{item.title}</div>
                          )}
                          {item.body && (
                            <div className="text-[11px] text-stone-400 break-words">
                              <MarkdownViewer content={item.body} compact />
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartEditCustomItem(item)}
                            disabled={isSaving || isAddingItem}
                            className="p-1 text-stone-500 hover:text-amber-300 cursor-pointer disabled:opacity-40"
                            title="Edit item"
                          >
                            <PencilSimple className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveCustomItem(item.id)}
                            disabled={isSaving || isAddingItem}
                            className="p-1 text-stone-500 hover:text-rose-400 cursor-pointer disabled:opacity-40"
                            title="Remove item"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {recap.section_settings.hero_image && (
              <div className="p-4 rounded-2xl bg-stone-900/70 border border-stone-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-amber-400" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-stone-200">
                      Photo of the Month
                    </h3>
                  </div>
                  {recap.featured_hero_image_id && (
                    <button
                      type="button"
                      onClick={() => void handleSelectHeroImage(null)}
                      className="text-[11px] text-stone-400 hover:text-rose-300 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {recap.data.hero_images.length === 0 ? (
                  <p className="text-xs text-stone-500">No approved hero images available.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                    {recap.data.hero_images.map((img) => {
                      const selected = recap.featured_hero_image_id === img.id;
                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => void handleSelectHeroImage(selected ? null : img.id)}
                          className={`group relative rounded-lg overflow-hidden border text-left cursor-pointer ${
                            selected
                              ? 'border-amber-400 ring-1 ring-amber-400/60'
                              : 'border-stone-800 hover:border-stone-600'
                          }`}
                        >
                          <img
                            src={img.image_url}
                            alt={img.title || 'Hero screenshot'}
                            className="w-full h-20 object-cover"
                          />
                          <div className="p-1.5 bg-stone-950/90">
                            <div className="text-[10px] font-semibold text-stone-200 truncate">
                              {img.title || 'Untitled'}
                            </div>
                            <div className="text-[9px] text-stone-400 truncate">
                              {img.credit}
                              {img.in_period ? ' • This month' : ''}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
};
