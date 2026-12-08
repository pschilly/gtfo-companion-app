import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowsClockwise,
  ArrowUp,
  CircleNotch,
  MagnifyingGlass,
  Medal,
  PencilSimple,
  Plus,
  Quotes,
  ShieldCheck,
  Sparkle,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AwardMutationPayload,
  createManagedAward,
  deleteManagedAward,
  fetchManagedAwards,
  ManagedAwardItem,
  reorderManagedAwards,
  updateManagedAward,
} from '../services/awardManageService';
import { stripHtml } from '../utils/formatters';

const DEFAULT_CATEGORIES = ['Campaign', 'Training Exercise', 'Achievement', 'Excellence'];
const AWARDS_PER_PAGE = 10;
const MAX_ARTWORK_BYTES = 8 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export const AwardsManageView: React.FC = () => {
  const { settings, userSession, permissions, devPermissionOverrides, addNotification, addLog } =
    useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [awards, setAwards] = useState<ManagedAwardItem[]>([]);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [serverPerms, setServerPerms] = useState(permissions.crud.awards);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  // Create / Edit modal state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAward, setEditingAward] = useState<ManagedAwardItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Campaign');
  const [formXpValue, setFormXpValue] = useState('0');
  const [formDescription, setFormDescription] = useState('');
  const [formCitationTemplate, setFormCitationTemplate] = useState('');
  const [formRequirements, setFormRequirements] = useState<string[]>([]);
  const [formNumeralAlignment, setFormNumeralAlignment] = useState<'left' | 'center' | 'right'>('center');
  const [formNumeralType, setFormNumeralType] = useState<'gold' | 'silver'>('gold');
  const [ribbonPreviewUrl, setRibbonPreviewUrl] = useState<string | null>(null);
  const [ribbonDataUrl, setRibbonDataUrl] = useState<string | null>(null);
  const [removeRibbon, setRemoveRibbon] = useState(false);
  const [medalPreviewUrl, setMedalPreviewUrl] = useState<string | null>(null);
  const [medalDataUrl, setMedalDataUrl] = useState<string | null>(null);
  const [removeMedal, setRemoveMedal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete & reorder state
  const [deletingAward, setDeletingAward] = useState<ManagedAwardItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReordering, setIsReordering] = useState(false);

  const ribbonInputRef = useRef<HTMLInputElement | null>(null);
  const medalInputRef = useRef<HTMLInputElement | null>(null);

  const effectivePerms =
    import.meta.env.DEV && devPermissionOverrides.enabled
      ? permissions.crud.awards
      : serverPerms || permissions.crud.awards;
  const canCreate = Boolean(effectivePerms?.can_create);
  const canUpdate = Boolean(effectivePerms?.can_update);
  const canDelete = Boolean(effectivePerms?.can_delete);
  const canReorder = Boolean(effectivePerms?.can_reorder);

  const loadAwards = useCallback(
    async (silent = false) => {
      if (!userSession?.hasPortalToken) {
        setIsLoading(false);
        return;
      }
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMsg(null);
      try {
        const res = await fetchManagedAwards(baseUrl, {}, userSession.accessToken);
        setAwards(Array.isArray(res.awards) ? res.awards : []);
        if (Array.isArray(res.categories) && res.categories.length > 0) {
          setCategories(res.categories);
        }
        if (res.permissions) {
          setServerPerms(res.permissions);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load awards catalog.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, userSession?.accessToken, userSession?.hasPortalToken]
  );

  useEffect(() => {
    void loadAwards();
  }, [loadAwards]);

  useEffect(() => {
    if (!isFormOpen && !deletingAward) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !isDeleting) {
        setIsFormOpen(false);
        setDeletingAward(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFormOpen, deletingAward, isSaving, isDeleting]);

  const filteredAwards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return awards.filter((aw) => {
      if (categoryFilter !== 'all' && aw.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        aw.name.toLowerCase().includes(q) ||
        aw.category.toLowerCase().includes(q) ||
        (aw.description && stripHtml(aw.description).toLowerCase().includes(q)) ||
        (aw.citation_template && aw.citation_template.toLowerCase().includes(q))
      );
    });
  }, [awards, categoryFilter, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [categoryFilter, searchQuery, filteredAwards.length]);

  const paginatedAwards = useMemo(() => {
    const start = (currentPage - 1) * AWARDS_PER_PAGE;
    return filteredAwards.slice(start, start + AWARDS_PER_PAGE);
  }, [filteredAwards, currentPage]);

  const isFiltered = categoryFilter !== 'all' || searchQuery.trim().length > 0;
  const totalIssuances = useMemo(
    () => awards.reduce((sum, aw) => sum + (aw.issuances_count || 0), 0),
    [awards]
  );
  const templateCount = useMemo(
    () => awards.filter((aw) => Boolean(aw.citation_template?.trim())).length,
    [awards]
  );

  const openCreateModal = () => {
    if (!canCreate) return;
    setEditingAward(null);
    setFormName('');
    setFormCategory(categories[0] || 'Campaign');
    setFormXpValue('0');
    setFormDescription('');
    setFormCitationTemplate('');
    setFormRequirements([]);
    setFormNumeralAlignment('center');
    setFormNumeralType('gold');
    setRibbonPreviewUrl(null);
    setRibbonDataUrl(null);
    setRemoveRibbon(false);
    setMedalPreviewUrl(null);
    setMedalDataUrl(null);
    setRemoveMedal(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (aw: ManagedAwardItem) => {
    if (!canUpdate) return;
    setEditingAward(aw);
    setFormName(aw.name || '');
    setFormCategory(aw.category || categories[0] || 'Campaign');
    setFormXpValue(String(aw.xp_value ?? 0));
    setFormDescription(aw.description ? stripHtml(aw.description) : '');
    setFormCitationTemplate(aw.citation_template || '');
    setFormRequirements((aw.requirements || []).map((r) => r.requirement));
    setFormNumeralAlignment(
      aw.numeral_alignment === 'left' || aw.numeral_alignment === 'right'
        ? aw.numeral_alignment
        : 'center'
    );
    setFormNumeralType(aw.numeral_type === 'silver' ? 'silver' : 'gold');
    setRibbonPreviewUrl(aw.ribbon_url || null);
    setRibbonDataUrl(null);
    setRemoveRibbon(false);
    setMedalPreviewUrl(aw.medal_url || null);
    setMedalDataUrl(null);
    setRemoveMedal(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleArtworkPick = async (file: File | undefined, kind: 'ribbon' | 'medal') => {
    if (!file) return;
    setFormError(null);
    if (file.size > MAX_ARTWORK_BYTES) {
      setFormError('Artwork image must be 8 MB or smaller.');
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      setFormError('Artwork must be a PNG, JPG, or WEBP image.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (kind === 'ribbon') {
        setRibbonDataUrl(dataUrl);
        setRibbonPreviewUrl(dataUrl);
        setRemoveRibbon(false);
      } else {
        setMedalDataUrl(dataUrl);
        setMedalPreviewUrl(dataUrl);
        setRemoveMedal(false);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to read selected image.');
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!formName.trim()) {
      setFormError('Award name is required.');
      return;
    }

    const parsedXp = Math.max(0, Math.floor(Number(formXpValue) || 0));
    const cleanedReqs = formRequirements
      .map((r) => r.trim())
      .filter(Boolean)
      .map((requirement) => ({ requirement }));

    const payload: AwardMutationPayload = {
      name: formName.trim(),
      category: formCategory,
      xp_value: parsedXp,
      description: formDescription.trim() || null,
      citation_template: formCitationTemplate.trim() || null,
      requirements: cleanedReqs,
      numeral_alignment: formNumeralAlignment,
      numeral_type: formNumeralType,
      ...(ribbonDataUrl ? { ribbon_data_url: ribbonDataUrl } : {}),
      ...(medalDataUrl ? { medal_data_url: medalDataUrl } : {}),
      ...(editingAward && removeRibbon && !ribbonDataUrl ? { remove_ribbon: true } : {}),
      ...(editingAward && removeMedal && !medalDataUrl ? { remove_medal: true } : {}),
    };

    setIsSaving(true);
    setFormError(null);
    try {
      const res = editingAward
        ? await updateManagedAward(baseUrl, editingAward.id, payload, userSession?.accessToken)
        : await createManagedAward(baseUrl, payload, userSession?.accessToken);

      setIsFormOpen(false);
      await loadAwards(true);
      addLog('success', 'PORTAL', res.message || `Saved award "${res.award.name}".`);
      addNotification({
        title: editingAward ? 'Award Updated' : 'Award Created',
        message: res.message || `Saved "${res.award.name}".`,
        category: 'app',
        actionTab: 'awards_manage',
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save award.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAward || isDeleting || !canDelete) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      const res = await deleteManagedAward(baseUrl, deletingAward.id, userSession?.accessToken);
      setDeletingAward(null);
      await loadAwards(true);
      addLog('success', 'PORTAL', res.message || `Deleted award "${deletingAward.name}".`);
      addNotification({
        title: 'Award Deleted',
        message: res.message || `"${deletingAward.name}" was removed.`,
        category: 'app',
        actionTab: 'awards_manage',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete award.');
      setDeletingAward(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleMoveOrder = async (awardId: number, direction: -1 | 1) => {
    if (!canReorder || isReordering || isFiltered) return;
    const idx = awards.findIndex((a) => a.id === awardId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= awards.length) return;

    const next = [...awards];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setAwards(next);
    setIsReordering(true);
    setErrorMsg(null);
    try {
      await reorderManagedAwards(
        baseUrl,
        next.map((a) => a.id),
        userSession?.accessToken
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save award order.');
      await loadAwards(true);
    } finally {
      setIsReordering(false);
    }
  };

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Awards Administration breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { label: 'Awards', icon: <Medal className="w-3.5 h-3.5" /> },
        ]}
        title="Awards & Decorations Management"
        subtitle="Create, edit, reorder, and manage Task Force decorations, artwork, XP values, and default citation templates."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAwards(true)}
              disabled={isRefreshing || isLoading}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-4 h-4 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs inline-flex items-center gap-1.5 shadow-lg shadow-amber-500/15 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" weight="bold" />
                <span>New Award</span>
              </button>
            )}
          </div>
        }
      />

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Configured Awards
            </p>
            <p className="text-2xl font-display font-bold text-amber-400 mt-1 tabular-nums">
              {awards.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
            <Medal className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Total Issuances
            </p>
            <p className="text-2xl font-display font-bold text-emerald-400 mt-1 tabular-nums">
              {totalIssuances.toLocaleString()}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
            <Sparkle className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Citation Templates
            </p>
            <p className="text-2xl font-display font-bold text-sky-300 mt-1 tabular-nums">
              {templateCount} / {awards.length}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center">
            <Quotes className="w-5 h-5 text-sky-300" />
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-2xl bg-stone-900/85 border border-stone-800">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-amber-500 text-stone-950 font-bold'
                : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
            }`}
          >
            All ({awards.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'bg-stone-950 text-stone-400 hover:text-stone-200 border border-stone-800'
              }`}
            >
              {cat} ({awards.filter((a) => a.category === cat).length})
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search awards or templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Awards List */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-3 shadow-xl">
        {isLoading ? (
          <div className="py-16 text-center text-xs text-stone-400 space-y-2">
            <CircleNotch className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
            <p>Loading Task Force awards...</p>
          </div>
        ) : filteredAwards.length === 0 ? (
          <div className="py-14 text-center text-xs text-stone-500 space-y-2">
            <Medal className="w-9 h-9 text-stone-600 mx-auto" />
            <p>No awards match your current filter.</p>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {paginatedAwards.map((aw) => {
                const globalIndex = awards.findIndex((item) => item.id === aw.id);
                return (
                  <div
                    key={aw.id}
                    className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800/90 hover:border-stone-700 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                      {/* Order Controls */}
                      {canReorder && !isFiltered && (
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isReordering || globalIndex <= 0}
                            onClick={() => void handleMoveOrder(aw.id, -1)}
                            className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 cursor-pointer"
                            title="Move higher in precedence"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <span className="text-[10px] font-mono text-stone-500 tabular-nums">
                            #{globalIndex + 1}
                          </span>
                          <button
                            type="button"
                            disabled={isReordering || globalIndex >= awards.length - 1}
                            onClick={() => void handleMoveOrder(aw.id, 1)}
                            className="p-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-amber-300 disabled:opacity-30 cursor-pointer"
                            title="Move lower in precedence"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}

                      {/* Artwork */}
                      <div className="flex items-center gap-3 shrink-0">
                        {aw.medal_url ? (
                          <img
                            src={aw.medal_url}
                            alt={`${aw.name} medal`}
                            className="w-11 h-14 object-contain rounded-lg bg-stone-900/90 border border-stone-800 p-1"
                          />
                        ) : (
                          <div className="w-11 h-14 rounded-lg bg-stone-900/90 border border-stone-800 flex items-center justify-center">
                            <Medal className="w-5 h-5 text-stone-600" />
                          </div>
                        )}
                        {aw.ribbon_url && (
                          <img
                            src={aw.ribbon_url}
                            alt={`${aw.name} ribbon`}
                            className="w-24 h-6 object-fill rounded border border-stone-800 hidden sm:block"
                          />
                        )}
                      </div>

                      {/* Details */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display font-bold text-sm text-stone-100 truncate">
                            {aw.name}
                          </h3>
                          <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-[10px] font-semibold uppercase text-amber-300">
                            {aw.category}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono text-[11px] font-bold">
                            +{aw.xp_value.toLocaleString()} XP
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-900 border border-stone-800 text-stone-300 text-[11px] font-mono tabular-nums">
                            {aw.issuances_count} issued
                          </span>
                          {aw.citation_template && (
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[10px] font-semibold inline-flex items-center gap-1">
                              <Quotes className="w-3 h-3" />
                              Template
                            </span>
                          )}
                        </div>
                        {aw.description && (
                          <p className="text-xs text-stone-400 line-clamp-2">
                            {stripHtml(aw.description)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                      {canUpdate && (
                        <button
                          type="button"
                          onClick={() => openEditModal(aw)}
                          className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <PencilSimple className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeletingAward(aw)}
                          className="p-2 rounded-xl bg-stone-900 hover:bg-rose-950/80 border border-stone-700 hover:border-rose-500/50 text-stone-400 hover:text-rose-200 transition-colors cursor-pointer"
                          title="Delete award"
                          aria-label={`Delete ${aw.name}`}
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar
              currentPage={currentPage}
              totalItems={filteredAwards.length}
              pageSize={AWARDS_PER_PAGE}
              onPageChange={setCurrentPage}
              itemLabel="awards"
            />
          </>
        )}
      </div>

      {/* Create / Edit Award Modal */}
      {isFormOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => {
              if (!isSaving) setIsFormOpen(false);
            }}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1460] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={editingAward ? `Edit ${editingAward.name}` : 'Create Award'}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl rounded-3xl border border-stone-800 bg-stone-900/95 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                    <Medal className="w-5 h-5" weight="duotone" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base text-stone-100 truncate">
                      {editingAward ? `Edit Award — ${editingAward.name}` : 'Create New Award'}
                    </h2>
                    <p className="text-xs text-stone-400">
                      Configure decoration metadata, artwork, requirements, and default citation template.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isSaving) setIsFormOpen(false);
                  }}
                  className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSubmitForm} className="flex-1 overflow-y-auto p-6 space-y-5">
                {formError && (
                  <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                    <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-200">
                      Award Name <span className="text-amber-400">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={255}
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="e.g., Distinguished Flying Cross"
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-200">
                      XP Value <span className="text-amber-400">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      required
                      value={formXpValue}
                      onChange={(e) => setFormXpValue(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-200">
                      Category <span className="text-amber-400">*</span>
                    </label>
                    <select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-200">
                      Numeral Position
                    </label>
                    <select
                      value={formNumeralAlignment}
                      onChange={(e) =>
                        setFormNumeralAlignment(e.target.value as 'left' | 'center' | 'right')
                      }
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-stone-200">
                      Numeral Type
                    </label>
                    <select
                      value={formNumeralType}
                      onChange={(e) => setFormNumeralType(e.target.value as 'gold' | 'silver')}
                      className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                    >
                      <option value="gold">Gold</option>
                      <option value="silver">Silver</option>
                    </select>
                  </div>
                </div>

                {/* Artwork Uploads */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Ribbon */}
                  <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-stone-200">Ribbon Image</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={ribbonInputRef}
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            void handleArtworkPick(e.target.files?.[0], 'ribbon');
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => ribbonInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UploadSimple className="w-3 h-3" />
                          <span>{ribbonPreviewUrl ? 'Replace' : 'Upload'}</span>
                        </button>
                        {ribbonPreviewUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setRibbonPreviewUrl(null);
                              setRibbonDataUrl(null);
                              setRemoveRibbon(true);
                            }}
                            className="p-1 rounded-lg bg-stone-900 hover:bg-rose-950/80 border border-stone-700 text-stone-400 hover:text-rose-200 cursor-pointer"
                            title="Remove ribbon"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-14 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-center p-2">
                      {ribbonPreviewUrl ? (
                        <img
                          src={ribbonPreviewUrl}
                          alt="Ribbon preview"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-stone-500">No ribbon uploaded</span>
                      )}
                    </div>
                  </div>

                  {/* Medal */}
                  <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-stone-200">Medal Image</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          ref={medalInputRef}
                          type="file"
                          accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                          onChange={(e) => {
                            void handleArtworkPick(e.target.files?.[0], 'medal');
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => medalInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UploadSimple className="w-3 h-3" />
                          <span>{medalPreviewUrl ? 'Replace' : 'Upload'}</span>
                        </button>
                        {medalPreviewUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setMedalPreviewUrl(null);
                              setMedalDataUrl(null);
                              setRemoveMedal(true);
                            }}
                            className="p-1 rounded-lg bg-stone-900 hover:bg-rose-950/80 border border-stone-700 text-stone-400 hover:text-rose-200 cursor-pointer"
                            title="Remove medal"
                          >
                            <Trash className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="h-14 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-center p-1.5">
                      {medalPreviewUrl ? (
                        <img
                          src={medalPreviewUrl}
                          alt="Medal preview"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-stone-500">No medal uploaded</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-stone-200">Description</label>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Award background and criteria summary..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 leading-relaxed resize-y"
                  />
                </div>

                {/* Citation Template */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-stone-200">
                    Citation Template
                  </label>
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={formCitationTemplate}
                    onChange={(e) => setFormCitationTemplate(e.target.value)}
                    placeholder="For exemplary service in {squadron}, {callsign} is hereby awarded the {award}..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 leading-relaxed resize-y"
                  />
                  <p className="text-[11px] text-stone-400">
                    Pre-filled automatically when issuing this award. Placeholders:{' '}
                    <code className="text-amber-300">{'{callsign}'}</code>,{' '}
                    <code className="text-amber-300">{'{name}'}</code>,{' '}
                    <code className="text-amber-300">{'{grade}'}</code>,{' '}
                    <code className="text-amber-300">{'{squadron}'}</code>,{' '}
                    <code className="text-amber-300">{'{award}'}</code>,{' '}
                    <code className="text-amber-300">{'{date}'}</code>.
                  </p>
                </div>

                {/* Requirements */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-stone-200">
                      Award Requirements
                    </label>
                    <button
                      type="button"
                      onClick={() => setFormRequirements((prev) => [...prev, ''])}
                      className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Requirement</span>
                    </button>
                  </div>
                  {formRequirements.length > 0 && (
                    <div className="space-y-2">
                      {formRequirements.map((req, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            maxLength={255}
                            value={req}
                            onChange={(e) =>
                              setFormRequirements((prev) =>
                                prev.map((item, i) => (i === idx ? e.target.value : item))
                              )
                            }
                            placeholder={`Requirement #${idx + 1}`}
                            className="flex-1 px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFormRequirements((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 rounded-lg bg-stone-950 hover:bg-rose-950/80 border border-stone-800 text-stone-400 hover:text-rose-200 cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    disabled={isSaving}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving || !formName.trim()}
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingAward ? 'Save Changes' : 'Create Award'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Confirmation Modal */}
      {deletingAward &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => {
              if (!isDeleting) setDeletingAward(null);
            }}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1460] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Delete Award"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-rose-500/40 bg-stone-900 p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base text-stone-100">
                    Delete Award?
                  </h3>
                  <p className="text-xs text-stone-300 leading-relaxed">
                    Are you sure you want to delete{' '}
                    <strong className="text-amber-300">{deletingAward.name}</strong>?
                    {deletingAward.issuances_count > 0
                      ? ` This award currently has ${deletingAward.issuances_count} recorded issuance(s).`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingAward(null)}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={isDeleting}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isDeleting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                  <span>Delete Award</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
